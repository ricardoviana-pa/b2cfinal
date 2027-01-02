import { trustedWalletPrice, assertWalletConfirmation } from "../services/wallet-price-validation";
import { isPartnerHome } from '../../shared/partnerHome';
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure } from "../_core/trpc";
import { KLARNA_DEFAULT_COUNTRY, isKlarnaCountry, klarnaAvailable, klarnaPreferredLocale, normalizeCountry } from "@shared/klarna";
import { checkAvailability, getQuoteWithDeadline, type QuoteResult } from "../services/guesty";
import {
  isBEApiConfigured,
  createBEQuote,
  createBEInstantReservation,
  getPaymentProvider,
  applyCouponToBEQuote,
} from "../services/guesty-booking";
import { guestyBEClient, type BEListingWithPrice } from "../lib/guesty";
import { getSearchHint, type SearchHint } from "../services/search-hint";
import { getDisplayedLowestNightly, getLowestNightlyBatch } from "../services/lowest-nightly";
import * as db from "../db";
import { partnerFeesOf } from "../services/tripwix";
import { sendBookingConfirmation, sendBookingFailureAlert } from "../services/transactional-email";
import { ratePlanPolicyFor, withTimeout } from "../services/rate-plan-policy";
import { recoveryDiscountCoupon, recoveryQuoteProof } from "../services/recovery-funnel";
import { blackFridayPublicCoupon, blackFridayPublicCodeValid, blackFridayVipActive, BLACK_FRIDAY_2026_VIP_CODE, BLACK_FRIDAY_2026_GENERAL_CODE } from "../services/black-friday-2026";
import { blackFridayPublicQuote, isBlackFridayDirectListing } from "../services/black-friday-quote";
import { planPolicyCode } from "@shared/cancellationPolicy";

/** Policy of the rate booked, from the listing's rate plan in Guesty — for
 *  the confirmation email. One classification (planPolicyCode): the
 *  non-refundable plan by code or name, a known code with the 100 % fee, else
 *  null → the email says "the cancellation terms of your rate" with a link.
 *  Bounded: a slow Guesty never holds the email for long. Guesty's internal
 *  plan name never reaches the guest. */
async function bookedRateCancellation(listingId?: string | null, ratePlanId?: string | null) {
  if (!listingId || !ratePlanId || ratePlanId === "N/A") return null;
  const plan = await withTimeout(
    ratePlanPolicyFor(listingId, ratePlanId).catch(() => null),
    10_000,
    null,
  );
  return plan ? { policy: planPolicyCode(plan) } : null;
}

/**
 * PayPal e Klarna, depois de a reserva existir: UMA confirmação por reserva.
 *
 * Checkout 2.0 (intentId no PI): a confirmação do hóspede é a do checkout
 * (9 línguas, resumo, política da tarifa), e sai uma só vez do
 * completeCheckoutIntent, daqui ou do webhook, conforme quem marcar o intent
 * como pago primeiro. A confirmação antiga (sem língua, sai em inglês) saía
 * também, sempre: o hóspede recebia duas.
 *
 * A antiga fica para o fluxo sem intent e para quando o checkout não fecha
 * (intent ilegível, BD em baixo, reserva que não bate certo): quem pagou
 * recebe sempre uma confirmação, e o erro continua a subir como antes.
 *
 * Vai para o email com que o hóspede pagou (`payment.guestEmail`, a metadata
 * do PI, já igual à do regresso ao site): o PayPal e o Klarna não gravam no
 * intent o email corrigido no passo 3, e a confirmação ia para o do passo 1.
 */
export async function confirmWalletBooking(
  payment: { intentId?: string | null; guestEmail?: string | null },
  reservation: { reservationId: string; confirmationCode: string },
  sendLegacyConfirmation: () => void,
): Promise<void> {
  if (!payment.intentId) {
    sendLegacyConfirmation();
    return;
  }
  const { completeCheckoutIntent } = await import("../services/checkout-confirmation");
  try {
    await completeCheckoutIntent(payment.intentId, reservation.reservationId, reservation.confirmationCode, undefined, {
      email: payment.guestEmail,
    });
  } catch (err) {
    sendLegacyConfirmation();
    throw err;
  }
}

async function partnerProperty(uid: string) {
  const { getPropertiesForSite } = await import('../services/properties-store');
  return (await getPropertiesForSite()).find((p: any) => isPartnerHome(p) && p.isActive !== false && p.supplierUid === uid) as any;
}
const partnerFees = partnerFeesOf;

/**
 * The uid of a partner home in a public request. The field is `partnerUid`
 * (Ricardo, 14 nov 2026: the supplier's name is not part of anything the
 * browser sends or receives). `tripwixUid` is the same value under its old
 * name: a page loaded before that deploy keeps working until it is reloaded.
 * Remove the old name once those pages are gone (early 2027).
 */
const partnerUidInput = {
  partnerUid: z.string().uuid().optional(),
  tripwixUid: z.string().uuid().optional(),
};
const hasPartnerUid = (v: { partnerUid?: string; tripwixUid?: string }) => Boolean(v.partnerUid || v.tripwixUid);
const partnerUidOf = (v: { partnerUid?: string; tripwixUid?: string }) => (v.partnerUid ?? v.tripwixUid) as string;

/**
 * Save a trip to the customer's account and award loyalty points.
 * Called after a successful reservation (inquiry or instant).
 * Silently skipped when user is not authenticated.
 */
async function recordTripForUser(ctx: any, params: {
  listingId: string;
  propertyName: string;
  propertyImage?: string;
  destination?: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  totalPrice?: number;
  currency?: string;
  confirmationCode: string;
  guestyReservationId: string;
  status: "upcoming" | "active" | "completed" | "cancelled";
}) {
  try {
    const user = ctx?.user;
    if (!user?.id) return;

    const nights = Math.max(
      1,
      Math.ceil(
        (new Date(params.checkOut).getTime() - new Date(params.checkIn).getTime()) / 86400000
      )
    );

    // Insert trip
    await db.createCustomerTrip({
      userId: user.id,
      propertyName: params.propertyName || "Portugal Active Home",
      propertyImage: params.propertyImage || null,
      destination: params.destination || null,
      checkIn: params.checkIn,
      checkOut: params.checkOut,
      guests: params.guests,
      nights,
      totalPrice: params.totalPrice ? Math.round(params.totalPrice) : 0,
      currency: params.currency || "EUR",
      status: params.status,
      confirmationCode: params.confirmationCode,
      guestyReservationId: params.guestyReservationId,
      pointsEarned: nights * 100,
    });

    // Points system removed, replaced by Returning Guest Programme
    const pointsToAward = 0;

    // Update profile stay counters
    const profile = await db.getCustomerProfile(user.id);
    if (profile) {
      await db.updateCustomerProfile(user.id, {
        totalStays: (profile.totalStays || 0) + 1,
        totalNights: (profile.totalNights || 0) + nights,
      } as any);
    }

    console.info(`[Booking] Trip saved for user ${user.id}: ${params.propertyName}, +${pointsToAward} pts`);
  } catch (err: any) {
    // Never let trip recording break the booking flow
    console.warn(`[Booking] Failed to record trip for user: ${err.message}`);
  }
}

export const bookingRouter = router({
  /** Day-by-day calendar availability for the PDP date picker */
  getCalendar: publicProcedure
    .input(
      z.object({
        listingId: z.string().min(1),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .query(async ({ input }) => {
      try {
        const { guestyBEClient } = await import("../lib/guesty");
        // BE API: GET /api/listings/{id}/calendar?from=X&to=Y
        // Returns flat array: [{ date, status, minNights, isBaseMinNights, cta, ctd }]
        const rawDays = await guestyBEClient.getCalendar(
          input.listingId,
          input.from,
          input.to
        );
        console.info(`[Booking] getCalendar (BE API) for ${input.listingId}: ${rawDays.length} days`);
        if (rawDays.length > 0) {
          console.info(`[Booking] getCalendar sample:`, JSON.stringify(rawDays[0]).slice(0, 250));
        }

        const days = rawDays.map((d: any) => ({
          date: d.date,
          status: d.status || "unavailable",
          minNights: d.minNights ?? undefined,
          price: d.price ?? undefined,
          cta: d.cta ?? undefined,
          ctd: d.ctd ?? undefined,
        }));
        return { days };
      } catch (error: any) {
        console.error(`[Booking] getCalendar FAILED: ${error.message}`);
        return { days: [] };
      }
    }),

  /**
   * "From €X per night" for the PDP — the LOWEST real bookable nightly rate in
   * the next 90 days (never the Guesty basePrice placeholder). Cached 8h.
   */
  lowestNightly: publicProcedure
    .input(z.object({
      listingId: z.string().min(1),
      basePrice: z.number().optional(),
      /** Partner home uid — set instead of a Guesty listingId on partner
       *  inventory, which is priced off their calendar rather than Guesty. */
      partnerUid: z.string().optional(),
      /** The same uid under its old name: pages loaded before 14 nov 2026 still send it. */
      tripwixUid: z.string().optional(),
    }))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");

      const partnerUid = input.partnerUid ?? input.tripwixUid;
      if (partnerUid) {
        const { getTripwixLowestNightly } = await import("../services/tripwix");
        // No catalogue fallback: the imported rate is the cheapest night of the
        // year and is not bookable on most dates. Same rule as our own homes —
        // a real price or none at all.
        const prop = await partnerProperty(partnerUid);
        const from = prop ? await getTripwixLowestNightly(partnerUid, prop.minNights) : null;
        return {
          from,
          source: from !== null ? ("calendar" as const) : ("none" as const),
          currency: "EUR",
        };
      }

      return getDisplayedLowestNightly(input.listingId);
    }),

  /**
   * Total for a specific stay in a partner home. These have no Guesty listing
   * and cannot be quoted through the normal path, but the supplier's calendar
   * carries a price per day, so the exact figure is known — which is what a
   * guest wants once they have picked dates, rather than a "from" price that
   * is the cheapest night of the whole year.
   */
  partnerQuote: publicProcedure
    .input(z.object({
      ...partnerUidInput,
      guests: z.number().int().min(1).max(100).optional(),
      checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      /** O painel manda-o depois de o pagamento recusar um preço antigo: passa ao lado da cache da edge. */
      fresh: z.number().optional(),
    }).refine(hasPartnerUid, 'partnerUid is required'))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", input.fresh ? "private, no-store" : "public, max-age=0, s-maxage=900, stale-while-revalidate=60");
      const { getPartnerQuote } = await import("../services/tripwix");

      const uid = partnerUidOf(input);
      const prop = await partnerProperty(uid);
      if (!prop) return null;
      const quote = await getPartnerQuote(uid, input.checkIn, input.checkOut, partnerFees(prop, input.guests));
      // Sem cotação (casa que o job ainda não leu, por exemplo logo depois de
      // um deploy): cache curta, para o preço aparecer assim que houver
      // calendário (revisão do PR #173, P173-R2).
      if (!quote && !input.fresh) ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
      if (!quote) return quote;
      // Cobrável já (partner-pay.ts): o painel troca o pedido pelo pagamento.
      const { partnerQuotePayable } = await import("../services/partner-pay");
      // payMode "charge": cobrado na reserva (desde 18 dez 2026; antes "hold").
      // payVersion sobe quando a sessão do Stripe muda: diz que versão está em produção.
      return { ...quote, payable: partnerQuotePayable(quote), payMode: "charge" as const, payVersion: 3 };
    }),

  /** Casa parceira: abre o pagamento de 100% da estadia (Stripe Checkout). */
  partnerPayStart: publicProcedure
    .input(z.object({
      // Opcionais: o painel já não os pede, o Stripe pede-os.
      email: z.string().email().max(320).optional(),
      name: z.string().trim().min(1).max(255).optional(),
      phone: z.string().max(50).optional(),
      message: z.string().max(5000).optional(),
      property: z.string().min(1).max(200),
      checkin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      checkout: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      guests: z.number().int().min(1).max(100),
      shownTotal: z.number().positive(),
      locale: z.string().max(10).optional(),
      returnPath: z.string().max(300),
    }))
    .mutation(async ({ input }) => {
      const { startPartnerPayment } = await import("../services/partner-pay");
      const { url } = await startPartnerPayment(input);
      return { url };
    }),

  /** O hóspede voltou do Stripe: a sessão ficou paga? */
  partnerPayStatus: publicProcedure
    .input(z.object({ sessionId: z.string().min(10).max(260) }))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "private, no-store");
      const { partnerPaymentStatus } = await import("../services/partner-pay");
      return partnerPaymentStatus(input.sessionId);
    }),

  /**
   * Day-by-day availability for a partner home, so its panel can show the same
   * calendar as the rest of the portfolio instead of native date inputs.
   *
   * null = availability not known yet (the background job has not read this
   * home, or its last good read is older than 48 h). It used to be [], which
   * the calendar draws as every date free (revisão do PR #173, P173-R2); the
   * panel now draws every date "on request".
   *
   * Otherwise every date of the window, and a date Tripwix did not return
   * (after the last day it publishes — nine homes stop on 2027-03-04) comes
   * as status "unknown" with no price: "on request", never free (verificação
   * de 29 out 2026, Tripwix P1).
   */
  partnerCalendar: publicProcedure
    .input(z.object({
      ...partnerUidInput,
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).refine(hasPartnerUid, 'partnerUid is required'))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=900, stale-while-revalidate=60");
      const { getPartnerCalendar } = await import("../services/tripwix");
      const uid = partnerUidOf(input);
      if (!await partnerProperty(uid)) return [];
      const days = await getPartnerCalendar(uid, input.startDate, input.endDate);
      if (!days) ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
      return days;
    }),

  /** Public catalogue pricing; published partner IDs only, bounded concurrency. */
  partnerPrices: publicProcedure
    .input(z.object({
      uids: z.array(z.string().uuid()).max(35),
      checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      guests: z.number().int().min(1).max(100).optional(),
    }).refine(v => !!v.checkIn === !!v.checkOut, 'Both dates are required'))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
      const { getPartnerQuote, getTripwixLowestNightly } = await import('../services/tripwix');
      const { hydrateTripwixCalendars } = await import('../services/tripwix-calendar');
      const { getPropertiesForSite } = await import('../services/properties-store');
      const wanted = new Set(input.uids);
      const properties = (await getPropertiesForSite()).filter((p: any) => isPartnerHome(p) && p.isActive !== false && wanted.has(p.supplierUid)) as any[];
      // Calendários em memória (o job refresca-os); a BD é lida numa só consulta
      // para as casas que este processo ainda não leu, nunca uma por casa.
      await hydrateTripwixCalendars(properties.map((p) => p.supplierUid));
      const result: Record<string, { from: number | null; quote: Awaited<ReturnType<typeof getPartnerQuote>> }> = {};
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(4, properties.length) }, async () => {
        while (next < properties.length) {
          const p = properties[next++];
          result[p.supplierUid] = input.checkIn && input.checkOut
            ? { from: null, quote: await getPartnerQuote(p.supplierUid, input.checkIn, input.checkOut, partnerFees(p, input.guests)) }
            : { from: await getTripwixLowestNightly(p.supplierUid, p.minNights), quote: null };
        }
      }));
      return result;
    }),

  /** "From €X" for a page of PLP cards — cached/DB-backed, warms in background. */
  lowestNightlyBatch: publicProcedure
    .input(z.object({ listingIds: z.array(z.string().min(1)).max(120) }))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=3600");
      return getLowestNightlyBatch(input.listingIds);
    }),

  /**
   * Pagamento em duas partes, antes do checkout (spec 4.1, pontos 1 e 2): a
   * página da casa e o passo 1 dizem logo que a estadia pode ir em duas
   * partes, com os valores e a data. As mesmas regras do checkout (flag,
   * tarifa, antecedência, mínimo); sem grupo de controlo, que só existe
   * depois de haver um checkout. Só a estadia: extras e Flex vão na 1.ª parte.
   */
  twoPartsPreview: publicProcedure
    .input(z.object({
      checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      policyCode: z.string().max(40),
      stayCents: z.number().int().min(0).max(100_000_000),
    }))
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=600");
      const { computePaymentOffer } = await import("../services/checkout-pricing");
      const { readTwoPartsConfig } = await import("../services/payment-plan");
      const { lisbonToday } = await import("@shared/cancellationPolicy");
      const config = { ...readTwoPartsConfig(), holdout: 0 };
      const offer = computePaymentOffer({
        breakdown: { stayCents: input.stayCents, receptionCents: 0, extrasCents: 0, flexCents: 0 },
        policy: input.policyCode,
        checkIn: input.checkIn,
        bookingDate: lisbonToday(new Date()),
        intentId: "preview",
        currency: "EUR",
        config,
      });
      if (!offer.available) return { available: false as const };
      return {
        available: true as const,
        amountNowCents: offer.split.depositCents,
        amountLaterCents: offer.split.balanceCents,
        chargeAt: offer.instants.chargeAt.toISOString(),
        incentive: offer.incentive,
      };
    }),

  /** Why a dated search found nothing, and the nearest dates that work.
   *  Cheap + cached: reads one representative listing's calendar. */
  searchHint: publicProcedure
    .input(
      z.object({
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guests: z.number().int().min(1).max(40).default(2),
      }),
    )
    .query(async ({ input, ctx }) => {
      ctx.res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=3600");
      try {
        return await getSearchHint(input.checkIn, input.checkOut, input.guests);
      } catch {
        return { reason: null, nights: 0 } satisfies SearchHint;
      }
    }),

  checkAvailability: publicProcedure
    .input(
      z.object({
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .query(async ({ input }) => {
      try {
        return await checkAvailability(input.listingId, input.checkIn, input.checkOut);
      } catch (error: any) {
        throw new Error(error.message || "Failed to check availability");
      }
    }),

  /**
   * Aplica um código promocional à quote BE existente (Revenue Management do
   * Guesty). O quoteId mantém-se válido para a reserva instantânea; devolve os
   * rates atualizados no mesmo formato do getQuote. Código vazio = remover.
   */
  applyCoupon: publicProcedure
    .input(
      z.object({
        quoteId: z.string().regex(/^[0-9a-f]{24}$/i),
        listingId: z.string().min(1).max(64),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        coupon: z.string().regex(/^[A-Za-z0-9_-]{0,40}$/),
      }),
    )
    .mutation(async ({ input }) => {
      // During the campaign, removing a manual code returns to the public 15%,
      // not an undiscounted quote. The BE POST replaces the existing code.
      const entered = input.coupon.trim().toUpperCase();
      if ((entered === BLACK_FRIDAY_2026_VIP_CODE && !blackFridayVipActive())
        || (entered === BLACK_FRIDAY_2026_GENERAL_CODE && !blackFridayPublicCodeValid())) {
        return { ok: false as const, reason: "invalid" as const };
      }
      const publicCode = blackFridayPublicCoupon() && await isBlackFridayDirectListing(input.listingId)
        ? blackFridayPublicCoupon() : null;
      const effectiveCode = publicCode && (!entered || entered === recoveryDiscountCoupon()) ? publicCode : entered;
      const coupons = effectiveCode ? [effectiveCode] : [];
      try {
        const r = await applyCouponToBEQuote({
          quoteId: input.quoteId,
          coupons,
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
        });
        if (coupons.length && !r.coupons.some((c) => c.code.toUpperCase() === coupons[0])) {
          return { ok: false as const, reason: "invalid" as const };
        }
        return {
          ok: true as const,
          quoteId: r.quoteId,
          nights: r.nights,
          ratePlanId: r.ratePlanId,
          pricing: r.pricing,
          total: r.total,
          ratePlanOptions: r.ratePlanOptions,
          coupons: r.coupons.map(({supplierReference: _supplierReference, ...coupon}) => coupon),
        };
      } catch (error: any) {
        if (error?.message === "INVALID_COUPON") return { ok: false as const, reason: "invalid" as const };
        throw new Error(error?.message || "Failed to apply promo code");
      }
    }),

  getQuote: publicProcedure
    .input(
      z.object({
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guests: z.number().int().min(1).max(30).default(2),
        recoveryIntentId: z.string().uuid().optional(),
      })
    )
    .query(async ({ input }) => {
      try {
        // Public 15% outranks abandoned-cart 5% while active. Always obtain
        // a private quote to prevent mutating a quote shared in the BE cache.
        // VIP/manual discounts may replace the public offer in checkout.
        if (blackFridayPublicCoupon()) {
          const campaign = await blackFridayPublicQuote(input);
          if (campaign) return campaign;
        }
        const coupon = input.recoveryIntentId ? recoveryDiscountCoupon() : null;
        if (coupon && input.recoveryIntentId) {
          const intent = await db.getBookingIntent(input.recoveryIntentId);
          if (intent && ["draft", "contact_captured", "payment_pending"].includes(intent.status) &&
              !intent.reservationId && intent.discountGiftUntil && intent.discountGiftUntil.getTime() > Date.now() &&
              intent.listingId === input.listingId && intent.checkIn === input.checkIn &&
              intent.checkOut === input.checkOut && intent.guests === input.guests) {
            const fresh = await createBEQuote({ ...input, fresh: true });
            const discounted = await applyCouponToBEQuote({ ...input, quoteId: fresh.quoteId, coupons: [coupon] });
            const planId = intent.ratePlanId ?? fresh.ratePlanId;
            const original = fresh.ratePlanOptions?.find(p => p.ratePlanId === planId);
            const updated = discounted.ratePlanOptions?.find(p => p.ratePlanId === planId);
            const applied = discounted.coupons.find(c => c.code.toUpperCase() === coupon);
            if (!applied ||
                !original || !updated || updated.total <= 0 || updated.total >= original.total) {
              throw new Error("Could not refresh the recovery offer.");
            }
            const { coupons: _coupons, ...quote } = discounted;
            return { ...quote, recoveryProof: recoveryQuoteProof(intent.id, quote.quoteId, intent.discountGiftUntil, applied.supplierReference ?? applied.code), available: true, source: "live", pricing: {
              ...quote.pricing, subtotal: quote.total, total: quote.total,
            } } satisfies QuoteResult & { recoveryProof: string };
          }
        }
        return await getQuoteWithDeadline(input.listingId, input.checkIn, input.checkOut, input.guests, 20_000);
      } catch (error: any) {
        throw new Error(error.message || "Failed to get quote");
      }
    }),

  /**
   * PLP live pricing — single Guesty BE API call returns ALL available listings with totalPrice.
   *
   * Uses GET /api/listings?checkIn=...&checkOut=...&fields=totalPrice
   * (see https://booking-api-docs.guesty.com/docs/retrieve-accurate-stay-pricing)
   *
   * Key behaviors per Guesty docs:
   * - totalPrice includes base rate + cleaning + service fees + taxes + all mandatory charges
   * - Guesty internally creates reservation quotes per rate plan and returns the minimum
   * - Only available listings are returned; absence is conclusive after all pages.
   * - Search totals are estimates; the checkout verifies its selected quote.
   * - Fetch up to 50 results per page and follow supplier cursors.
   */
  getBatchQuotes: publicProcedure
    .input(
      z.object({
        listings: z.array(
          z.object({
            listingId: z.string().min(1),
            slug: z.string().min(1),
          })
        ).min(1).max(100),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guests: z.number().int().min(1).max(30).default(2),
      })
    )
    .query(async ({ input }) => {
      const { listings, checkIn, checkOut, guests } = input;
      const nights = Math.ceil(
        (new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000
      );

      console.info(`[PLP] Fetching live pricing via GET /api/listings for ${listings.length} properties, ${checkIn}→${checkOut}, ${guests}g`);

      // Build guestyId → slug map for matching response back to our properties
      const idToSlug = new Map<string, string>();
      for (const { listingId, slug } of listings) {
        idToSlug.set(listingId, slug);
      }

      const results: Record<string, QuoteResult> = {};

      try {
        // Fetch the supplier search, then map it to the requested cards.
        // A six-card homepage must not restrict the supplier search to six.
        const response = await guestyBEClient.getListingsWithPricing({
          checkIn,
          checkOut,
          minOccupancy: guests > 1 ? guests : undefined,
        });

        const availableIds = new Set<string>();

        for (const listing of response.results) {
          const slug = idToSlug.get(listing._id);
          if (!slug) continue; // Listing not in our catalogue

          availableIds.add(listing._id);

          const totalPrice = listing.totalPrice ?? 0;
          const basePrice = listing.prices?.basePrice ?? 0;
          const cleaningFee = listing.prices?.cleaningFee ?? 0;
          const nightlyRate = totalPrice > 0 && nights > 0
            ? (totalPrice - cleaningFee) / nights
            : basePrice;

          results[slug] = {
            available: true,
            listingId: listing._id,
            checkIn,
            checkOut,
            nights,
            currency: listing.prices?.currency || "EUR",
            pricing: {
              nightlyRate: Math.round(nightlyRate * 100) / 100,
              totalNights: Math.round((totalPrice - cleaningFee) * 100) / 100,
              cleaningFee,
              subtotal: totalPrice,
              total: totalPrice,
            },
            source: "live",
          };
        }

        // Only a complete supplier search can establish absence.
        for (const { listingId, slug } of listings) {
          if (response.complete && !availableIds.has(listingId) && !results[slug]) {
            results[slug] = {
              available: false,
              listingId,
              checkIn,
              checkOut,
              nights,
              currency: "EUR",
              pricing: { nightlyRate: 0, totalNights: 0, cleaningFee: 0, subtotal: 0, total: 0 },
              source: "request",
              fallbackMessage: "Not available for selected dates",
            };
          }
        }

        const liveCount = Object.values(results).filter(r => r.source === "live").length;
        const unavailCount = Object.values(results).filter(r => !r.available).length;
        console.info(`[PLP] Done: ${liveCount} available with live pricing, ${unavailCount} unavailable`);

      } catch (err: any) {
        console.error(`[PLP] GET /api/listings pricing call failed: ${err?.message || err}`);
        // Return empty — client falls back to catalogue base prices
      }

      return results;
    }),

  /** Booking Engine API — for on-site checkout with payment */
  isBECheckoutAvailable: publicProcedure.query(() => {
    const configured = isBEApiConfigured();
    console.info(`[Booking] isBECheckoutAvailable: ${configured}`);
    return configured;
  }),

  createBEQuote: publicProcedure
    .input(
      z.object({
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guests: z.number().int().min(1).max(30).default(2),
        guestName: z.string().optional(),
        guestEmail: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      if (!isBEApiConfigured()) throw new Error("Booking Engine API not configured");
      try {
        console.info(`[Booking] Creating BE quote for listing=${input.listingId}, ${input.checkIn}→${input.checkOut}, guests=${input.guests}`);
        const [first, ...rest] = (input.guestName || "Guest").split(" ");
        const result = await createBEQuote({
          ...input,
          guestFirstName: first,
          guestLastName: rest.join(" ") || first,
          guestEmail: input.guestEmail,
        });
        console.info(`[Booking] BE quote OK: quoteId=${result.quoteId}, total=${result.total}, plans=${result.ratePlanOptions?.length ?? 0}`);
        return result;
      } catch (error: any) {
        console.error(`[Booking] BE quote FAILED: ${error.message}`);
        throw new Error(error.message || "Failed to get quote");
      }
    }),

  createBEInstantReservation: publicProcedure
    .input(
      z.object({
        quoteId: z.string().min(1),
        ratePlanId: z.string().min(1),
        ccToken: z.string().min(1),
        guestName: z.string().min(2),
        guestEmail: z.string().email(),
        guestPhone: z.string().min(5),
        policy: z.record(z.string(), z.unknown()).optional(),
        // Extra fields for trip recording
        listingId: z.string().optional(),
        propertyName: z.string().optional(),
        propertyImage: z.string().optional(),
        destination: z.string().optional(),
        checkIn: z.string().optional(),
        checkOut: z.string().optional(),
        guests: z.number().optional(),
        totalPrice: z.number().optional(),
        currency: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!isBEApiConfigured()) throw new Error("Booking Engine API not configured");

      // ── Server-side validation: protect against malformed or tampered requests ──
      // ccToken MUST be a Stripe payment method (pm_) — old tok_ tokens are not SCA compliant
      if (!input.ccToken.startsWith("pm_")) {
        throw new Error("Invalid payment method. Please use a card that supports secure authentication.");
      }
      // quoteId sanity check — Guesty IDs are 24-char hex ObjectIds
      if (!/^[a-f0-9]{24}$/i.test(input.quoteId)) {
        throw new Error("Invalid quote reference. Please refresh and try again.");
      }
      // Amount sanity: reject obviously wrong totals (< €10 or > €100,000)
      if (input.totalPrice !== undefined) {
        if (input.totalPrice < 10 || input.totalPrice > 100_000) {
          console.error(`[Booking] SUSPICIOUS amount: €${input.totalPrice} for quoteId=${input.quoteId}`);
          throw new Error("The booking amount appears incorrect. Please refresh the page and try again.");
        }
      }
      // Guest email domain check — reject clearly fake emails
      const emailDomain = input.guestEmail.split("@")[1]?.toLowerCase() || "";
      if (emailDomain === "example.com" || emailDomain === "test.com") {
        throw new Error("Please provide a valid email address for your booking confirmation.");
      }

      try {
        console.info(`[Booking] Creating instant reservation: quoteId=${input.quoteId}, amount=€${input.totalPrice || "?"}, guest=${input.guestEmail}`);
        const result = await createBEInstantReservation({
          ...input,
          policy: input.policy || {},
        });

        // ── Post-charge verification (fire-and-forget, never blocks the booking) ──
        // Guesty does NOT charge the card at /instant time: the charge is executed by
        // the listing's Auto-Payment policy. If no policy fires, the reservation
        // silently stays "Not paid" with "Next payment: Unscheduled". Check after a
        // grace period (Guesty folio settles within ~60s) and alert operations.
        if (result.reservationId) {
          setTimeout(async () => {
            try {
              const { fetchReservationPaymentState } = await import("../services/guesty-openapi-paypal");
              const state = await fetchReservationPaymentState(result.reservationId);
              if (!state) return; // could not read — don't alarm on API noise
              const hasMoneyMovement =
                (state.totalPaid ?? 0) > 0 || state.payments.length > 0;
              if (!hasMoneyMovement) {
                console.error(
                  `[BE Booking] UNPAID: reservation ${result.reservationId} (${result.confirmationCode}) has no payment collected or scheduled — check the listing's Guesty Auto-Payment policy. balanceDue=${state.balanceDue}`
                );
                sendBookingFailureAlert({
                  quoteId: input.quoteId,
                  ratePlanId: input.ratePlanId,
                  ccTokenPrefix: input.ccToken.slice(0, 6),
                  guestName: input.guestName,
                  guestEmail: input.guestEmail,
                  guestPhone: input.guestPhone,
                  propertyName: input.propertyName,
                  listingId: input.listingId,
                  checkIn: input.checkIn,
                  checkOut: input.checkOut,
                  guests: input.guests,
                  totalPrice: input.totalPrice,
                  currency: input.currency,
                  errorMessage: `Reservation ${result.confirmationCode} was CREATED but no payment was collected or scheduled (Guesty shows "Not paid"). Likely missing Auto-Payment policy on the listing. Collect the payment manually in Guesty.`,
                  timestamp: new Date().toISOString(),
                }).catch(() => {});
              }
            } catch (verifyErr: any) {
              console.warn(`[BE Booking] Payment verification failed (non-blocking): ${verifyErr?.message || verifyErr}`);
            }
          }, 120_000);
        }

        // Record to customer account (non-blocking)
        if (input.checkIn && input.checkOut) {
          await recordTripForUser(ctx, {
            listingId: input.listingId || "",
            propertyName: input.propertyName || "Portugal Active Home",
            propertyImage: input.propertyImage,
            destination: input.destination,
            checkIn: input.checkIn,
            checkOut: input.checkOut,
            guests: input.guests || 2,
            totalPrice: input.totalPrice,
            currency: input.currency,
            confirmationCode: result.confirmationCode,
            guestyReservationId: result.reservationId,
            status: "upcoming",
          });
        }

        // Send booking confirmation email (non-blocking, never breaks booking).
        // Fire-and-forget like PayPal/Klarna: the card was already charged, so
        // the response never waits for the rate-plan lookup or the email.
        void bookedRateCancellation(input.listingId, input.ratePlanId)
          .then((cancellation) =>
            sendBookingConfirmation({
              guestName: input.guestName,
              guestEmail: input.guestEmail,
              propertyName: input.propertyName || "Portugal Active Home",
              destination: input.destination,
              checkIn: input.checkIn || "",
              checkOut: input.checkOut || "",
              guests: input.guests || 2,
              totalPrice: input.totalPrice,
              confirmationCode: result.confirmationCode,
              cancellation,
            }),
          )
          .catch((emailErr: any) => {
            console.warn(`[Booking] Confirmation email failed (non-blocking): ${emailErr?.message || emailErr}`);
          });

        return result;
      } catch (error: any) {
        // ── CRITICAL: Booking failed after Stripe PM was created ──
        // The guest may have been charged. Alert the reservations team immediately.
        sendBookingFailureAlert({
          quoteId: input.quoteId,
          ratePlanId: input.ratePlanId,
          ccTokenPrefix: input.ccToken.slice(0, 6),
          guestName: input.guestName,
          guestEmail: input.guestEmail,
          guestPhone: input.guestPhone,
          propertyName: input.propertyName,
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guests: input.guests,
          totalPrice: input.totalPrice,
          currency: input.currency,
          errorMessage: error.message || "Unknown error",
          timestamp: new Date().toISOString(),
        }).catch(() => {}); // Never let alert email failure mask the booking error

        throw new Error(error.message || "Failed to create reservation");
      }
    }),

  getPaymentProvider: publicProcedure
    .input(z.object({ listingId: z.string().min(1) }))
    .query(async ({ input }) => {
      if (!isBEApiConfigured()) return null;
      try {
        return await getPaymentProvider(input.listingId);
      } catch {
        return null;
      }
    }),

  /** Returns Stripe publishable key when BE+Stripe configured.
   *  Connected account is resolved per-listing via getPaymentProvider — never from env var.
   *  This eliminates the race condition where a stale/wrong STRIPE_ACCOUNT_ID env var
   *  caused the PaymentElement to load on the wrong Stripe account. */
  getStripeConfig: publicProcedure.query(() => {
    const key = process.env.STRIPE_PUBLISHABLE_KEY;
    const beConfigured = isBEApiConfigured();
    console.info(`[Booking] getStripeConfig: BE=${beConfigured}, STRIPE_KEY=${key ? 'set(' + key.slice(0, 10) + '...)' : 'MISSING'}`);
    if (!beConfigured || !key) return null;
    return {
      publishableKey: key,
      stripeAccountId: null, // Resolved per-listing via getPaymentProvider
    };
  }),

  // ── PayPal payment flow ────────────────────────────────────────────────────
  // Parallel path to the card flow. Uses platform Stripe account (not per-listing
  // connected account) + Guesty Open API (not Booking Engine API).

  createPayPalPaymentIntent: publicProcedure
    .input(
      z.object({
        amount: z.number().int().min(1000).max(10_000_000),
        currency: z.string().length(3),
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guestEmail: z.string().email(),
        guestName: z.string().min(2),
        numberOfAdults: z.number().int().min(1).max(30),
        numberOfChildren: z.number().int().min(0).max(20).default(0),
        numberOfInfants: z.number().int().min(0).max(10).default(0),
        ratePlanId: z.string().optional(),
        returnUrl: z.string().url(),
        /** Checkout 2.0: quando presente, o amount é validado e substituído pelo total canónico do servidor */
        intentId: z.string().max(64).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const trusted = await trustedWalletPrice(input);
      const amountCents = trusted.amount;
      const { createPayPalPaymentIntent } = await import("../services/stripe-paypal");
      const pi = await createPayPalPaymentIntent({
        amount: amountCents,
        currency: input.currency,
        metadata: {
          source: "website-paypal",
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guestEmail: input.guestEmail,
          guestName: input.guestName,
          numberOfAdults: String(input.numberOfAdults),
          numberOfChildren: String(input.numberOfChildren),
          numberOfInfants: String(input.numberOfInfants),
          // The webhook creates the Guesty reservation from this metadata alone;
          // without ratePlanId it lands on the listing's default rate plan, gets
          // re-priced, and the payment record is rejected ("Not paid").
          ratePlanId: trusted.ratePlanId,
          ...(input.intentId ? { intentId: input.intentId } : {}),
        },
      });
      return {
        clientSecret: pi.client_secret!,
        paymentIntentId: pi.id,
      };
    }),

  confirmPayPalBooking: publicProcedure
    .input(
      z.object({
        paymentIntentId: z.string().min(1),
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guestFirstName: z.string().min(1),
        guestLastName: z.string().min(1),
        guestEmail: z.string().email(),
        guestPhone: z.string().optional(),
        numberOfAdults: z.number().int().min(1).max(30),
        numberOfChildren: z.number().int().min(0).max(20).default(0),
        numberOfInfants: z.number().int().min(0).max(10).default(0),
        totalAmount: z.number().min(10).max(100_000),
        currency: z.string().length(3),
        ratePlanId: z.string().optional(),
        propertyName: z.string().optional(),
        propertyImage: z.string().optional(),
        destination: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { getPaymentIntent, updatePaymentIntentMetadata } = await import("../services/stripe-paypal");
      const { createReservationViaOpenApi, recordExternalPayment } = await import("../services/guesty-openapi-paypal");
      const { getOrCreateReservation } = await import("../lib/paypal-idempotency");

      const pi = await getPaymentIntent(input.paymentIntentId);
      assertWalletConfirmation(pi, input, "website-paypal");
      input.ratePlanId = pi.metadata.ratePlanId || undefined;

      const stripePort = {
        getMetadata: async (id: string) => (await getPaymentIntent(id)).metadata ?? {},
        setMetadata: (id: string, partial: Record<string, string>) => updatePaymentIntentMetadata(id, partial),
      };

      let reservation: { reservationId: string; confirmationCode: string; status: string };
      try {
        reservation = await getOrCreateReservation(input.paymentIntentId, stripePort, {
          createReservation: () =>
            createReservationViaOpenApi({
              listingId: input.listingId,
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              guestFirstName: input.guestFirstName,
              guestLastName: input.guestLastName,
              guestEmail: input.guestEmail,
              guestPhone: input.guestPhone,
              numberOfAdults: input.numberOfAdults,
              numberOfChildren: input.numberOfChildren,
              numberOfInfants: input.numberOfInfants,
              stripePaymentIntentId: input.paymentIntentId,
              ratePlanId: input.ratePlanId,
            }),
          recordPayment: (reservationId: string) =>
            recordExternalPayment(reservationId, input.totalAmount, input.currency, input.paymentIntentId),
          onRecordPaymentFailure: (reservationId, error) => {
            sendBookingFailureAlert({
              quoteId: `PayPal PI ${input.paymentIntentId}`,
              ratePlanId: input.ratePlanId || "N/A",
              ccTokenPrefix: "paypal",
              guestName: `${input.guestFirstName} ${input.guestLastName}`,
              guestEmail: input.guestEmail,
              guestPhone: input.guestPhone || "",
              propertyName: input.propertyName,
              listingId: input.listingId,
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              guests: input.numberOfAdults + input.numberOfChildren,
              totalPrice: input.totalAmount,
              currency: input.currency,
              errorMessage: `Guest PAID but the payment could not be recorded on Guesty reservation ${reservationId} — it shows as NOT PAID. Record the payment manually. Error: ${(error as any)?.message || error}`,
              timestamp: new Date().toISOString(),
            }).catch(() => {});
          },
        });
      } catch (guestyError: any) {
        console.error("[PayPal] CRITICAL: Payment succeeded but Guesty reservation failed", {
          paymentIntentId: input.paymentIntentId,
          error: guestyError.message,
        });
        sendBookingFailureAlert({
          quoteId: "N/A (PayPal)",
          ratePlanId: "N/A",
          ccTokenPrefix: "paypal",
          guestName: `${input.guestFirstName} ${input.guestLastName}`,
          guestEmail: input.guestEmail,
          guestPhone: input.guestPhone || "",
          propertyName: input.propertyName,
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guests: input.numberOfAdults + input.numberOfChildren,
          totalPrice: input.totalAmount,
          currency: input.currency,
          errorMessage: guestyError.message,
          timestamp: new Date().toISOString(),
        }).catch(() => {});
        throw new Error(
          "Your payment was received but we couldn't create the reservation automatically. " +
          `Our team has been notified. Reference: ${input.paymentIntentId}`
        );
      }

      recordTripForUser(ctx, {
        listingId: input.listingId,
        propertyName: input.propertyName || "Portugal Active Home",
        propertyImage: input.propertyImage,
        destination: input.destination,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        guests: input.numberOfAdults + input.numberOfChildren,
        totalPrice: input.totalAmount,
        currency: input.currency,
        confirmationCode: reservation.confirmationCode,
        guestyReservationId: reservation.reservationId,
        status: "upcoming",
      });

      // Uma confirmação por reserva (confirmWalletBooking). A antiga, quando sai,
      // é fire-and-forget: a política da tarifa lê-se primeiro (cache, com
      // limite de tempo) e depois o email segue.
      await confirmWalletBooking(pi.metadata ?? {}, reservation, () => {
        void bookedRateCancellation(input.listingId, input.ratePlanId).then((cancellation) => sendBookingConfirmation({
          guestName: `${input.guestFirstName} ${input.guestLastName}`,
          guestEmail: input.guestEmail,
          propertyName: input.propertyName || "Portugal Active Home",
          destination: input.destination,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guests: input.numberOfAdults + input.numberOfChildren,
          totalPrice: input.totalAmount,
          confirmationCode: reservation.confirmationCode,
          cancellation,
        })).catch((err: any) => {
          console.warn(`[PayPal] Confirmation email failed (non-blocking): ${err.message}`);
        });
      });
      return {
        reservationId: reservation.reservationId,
        confirmationCode: reservation.confirmationCode,
        status: reservation.status,
        totalPaidCents: pi.amount_received,
      };
    }),

  createKlarnaPaymentIntent: publicProcedure
    .input(
      z.object({
        amount: z.number().int().min(1000).max(10_000_000),
        currency: z.string().length(3),
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guestEmail: z.string().email(),
        guestName: z.string().min(2),
        numberOfAdults: z.number().int().min(1).max(30),
        numberOfChildren: z.number().int().min(0).max(20).default(0),
        numberOfInfants: z.number().int().min(0).max(10).default(0),
        ratePlanId: z.string().optional(),
        /** Checkout 2.0: quando presente, o amount é validado e substituído pelo total canónico do servidor */
        intentId: z.string().max(64).optional(),
        /** País de faturação lido do telefone do hóspede (shared/klarna.ts).
         *  Validado aqui; clientes antigos sem o campo ficam em PT. */
        billingCountry: z.string().regex(/^[A-Za-z]{2}$/).optional(),
        /** Língua do site, para a página da Klarna sair na língua do hóspede. */
        locale: z.string().max(12).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const trusted = await trustedWalletPrice(input);
      const amountCents = trusted.amount;
      // O servidor decide o país de faturação: o do checkout, validado contra
      // os países e tectos em que a Klarna se oferece em EUR; "PT" para
      // clientes antigos e com o interruptor de emergência ligado. A resposta
      // devolve o país decidido e o browser confirma com ESSE.
      const { klarnaBillingCountryForcedPt } = await import("../services/recovery-funnel");
      const requested = normalizeCountry(input.billingCountry);
      const billingCountry = klarnaBillingCountryForcedPt() || !requested ? KLARNA_DEFAULT_COUNTRY : requested;
      if (!isKlarnaCountry(billingCountry)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Klarna is not available for billing country ${billingCountry}` });
      }
      if (!klarnaAvailable(billingCountry, amountCents)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Klarna is not available for this amount in ${billingCountry}` });
      }
      const { createKlarnaPaymentIntent } = await import("../services/stripe-klarna");
      const pi = await createKlarnaPaymentIntent({
        amount: amountCents,
        currency: input.currency,
        preferredLocale: klarnaPreferredLocale(input.locale, billingCountry),
        metadata: {
          source: "website-klarna",
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guestEmail: input.guestEmail,
          guestName: input.guestName,
          numberOfAdults: String(input.numberOfAdults),
          numberOfChildren: String(input.numberOfChildren),
          numberOfInfants: String(input.numberOfInfants),
          // The webhook creates the Guesty reservation from this metadata alone;
          // without ratePlanId it lands on the listing's default rate plan, gets
          // re-priced, and the payment record is rejected ("Not paid").
          ratePlanId: trusted.ratePlanId,
          ...(input.intentId ? { intentId: input.intentId } : {}),
          billingCountry,
        },
      });
      return {
        clientSecret: pi.client_secret!,
        paymentIntentId: pi.id,
        billingCountry,
      };
    }),

  confirmKlarnaBooking: publicProcedure
    .input(
      z.object({
        paymentIntentId: z.string().min(1),
        listingId: z.string().min(1),
        checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        guestFirstName: z.string().min(1),
        guestLastName: z.string().min(1),
        guestEmail: z.string().email(),
        guestPhone: z.string().optional(),
        numberOfAdults: z.number().int().min(1).max(30),
        numberOfChildren: z.number().int().min(0).max(20).default(0),
        numberOfInfants: z.number().int().min(0).max(10).default(0),
        totalAmount: z.number().min(10).max(100_000),
        currency: z.string().length(3),
        ratePlanId: z.string().optional(),
        propertyName: z.string().optional(),
        propertyImage: z.string().optional(),
        destination: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { getPaymentIntent, updatePaymentIntentMetadata } = await import("../services/stripe-klarna");
      const { createReservationViaOpenApi, recordExternalPayment } = await import("../services/guesty-openapi-paypal");
      const { getOrCreateReservation } = await import("../lib/paypal-idempotency");

      const pi = await getPaymentIntent(input.paymentIntentId);
      assertWalletConfirmation(pi, input, "website-klarna");
      input.ratePlanId = pi.metadata.ratePlanId || undefined;

      const stripePort = {
        getMetadata: async (id: string) => (await getPaymentIntent(id)).metadata ?? {},
        setMetadata: (id: string, partial: Record<string, string>) => updatePaymentIntentMetadata(id, partial),
      };

      let reservation: { reservationId: string; confirmationCode: string; status: string };
      try {
        reservation = await getOrCreateReservation(input.paymentIntentId, stripePort, {
          createReservation: () =>
            createReservationViaOpenApi({
              listingId: input.listingId,
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              guestFirstName: input.guestFirstName,
              guestLastName: input.guestLastName,
              guestEmail: input.guestEmail,
              guestPhone: input.guestPhone,
              numberOfAdults: input.numberOfAdults,
              numberOfChildren: input.numberOfChildren,
              numberOfInfants: input.numberOfInfants,
              stripePaymentIntentId: input.paymentIntentId,
              ratePlanId: input.ratePlanId,
            }),
          recordPayment: (reservationId: string) =>
            recordExternalPayment(reservationId, input.totalAmount, input.currency, input.paymentIntentId),
          onRecordPaymentFailure: (reservationId, error) => {
            sendBookingFailureAlert({
              quoteId: `Klarna PI ${input.paymentIntentId}`,
              ratePlanId: input.ratePlanId || "N/A",
              ccTokenPrefix: "klarna",
              guestName: `${input.guestFirstName} ${input.guestLastName}`,
              guestEmail: input.guestEmail,
              guestPhone: input.guestPhone || "",
              propertyName: input.propertyName,
              listingId: input.listingId,
              checkIn: input.checkIn,
              checkOut: input.checkOut,
              guests: input.numberOfAdults + input.numberOfChildren,
              totalPrice: input.totalAmount,
              currency: input.currency,
              errorMessage: `Guest PAID but the payment could not be recorded on Guesty reservation ${reservationId} — it shows as NOT PAID. Record the payment manually. Error: ${(error as any)?.message || error}`,
              timestamp: new Date().toISOString(),
            }).catch(() => {});
          },
        });
      } catch (guestyError: any) {
        console.error("[Klarna] CRITICAL: Payment succeeded but Guesty reservation failed", {
          paymentIntentId: input.paymentIntentId,
          error: guestyError.message,
        });
        sendBookingFailureAlert({
          quoteId: "N/A (Klarna)",
          ratePlanId: "N/A",
          ccTokenPrefix: "klarna",
          guestName: `${input.guestFirstName} ${input.guestLastName}`,
          guestEmail: input.guestEmail,
          guestPhone: input.guestPhone || "",
          propertyName: input.propertyName,
          listingId: input.listingId,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guests: input.numberOfAdults + input.numberOfChildren,
          totalPrice: input.totalAmount,
          currency: input.currency,
          errorMessage: guestyError.message,
          timestamp: new Date().toISOString(),
        }).catch(() => {});
        throw new Error(
          "Your payment was received but we couldn't create the reservation automatically. " +
          `Our team has been notified. Reference: ${input.paymentIntentId}`
        );
      }

      recordTripForUser(ctx, {
        listingId: input.listingId,
        propertyName: input.propertyName || "Portugal Active Home",
        propertyImage: input.propertyImage,
        destination: input.destination,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        guests: input.numberOfAdults + input.numberOfChildren,
        totalPrice: input.totalAmount,
        currency: input.currency,
        confirmationCode: reservation.confirmationCode,
        guestyReservationId: reservation.reservationId,
        status: "upcoming",
      });

      // Uma confirmação por reserva (confirmWalletBooking), como no PayPal.
      await confirmWalletBooking(pi.metadata ?? {}, reservation, () => {
        void bookedRateCancellation(input.listingId, input.ratePlanId).then((cancellation) => sendBookingConfirmation({
          guestName: `${input.guestFirstName} ${input.guestLastName}`,
          guestEmail: input.guestEmail,
          propertyName: input.propertyName || "Portugal Active Home",
          destination: input.destination,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          guests: input.numberOfAdults + input.numberOfChildren,
          totalPrice: input.totalAmount,
          confirmationCode: reservation.confirmationCode,
          cancellation,
        })).catch((err: any) => {
          console.warn(`[Klarna] Confirmation email failed (non-blocking): ${err.message}`);
        });
      });
      return {
        reservationId: reservation.reservationId,
        confirmationCode: reservation.confirmationCode,
        status: reservation.status,
        totalPaidCents: pi.amount_received,
      };
    }),
});
