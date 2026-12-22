/**
 * Leituras do Guesty para a vigilância dos folios (folio-guard), pelos
 * endpoints novos. A API antiga de reservas (GET /v1/reservations[/:id] com
 * `money`) sai a 1 mar 2027; até lá, quem chama volta a ela se isto falhar.
 *
 * Onde está cada campo que o folio-guard lia do `money` antigo (medido em
 * produção a 8 dez 2026, 77 reservas diretas, todas iguais ao cêntimo):
 * - `fareAccommodation` = `rawAccommodationFare` do GET /v1/guest-folio/overview
 * - `fareCleaning`      = `rawCleaningFee` do mesmo
 * - `hostPayout`        = `hostPayout` do GET /v1/payments (e do overview)
 * - `totalPaid`, `balanceDue`, `payments[]` (com a nota do PI) = GET /v1/payments
 *
 * A pesquisa (GET /v1/reservations-v3/search) deu as mesmas 443 reservas que
 * a listagem antiga, com origem, criação, estado, datas e nota iguais. Mas
 * chama ao id `reservationId`, guarda a casa em `stay[0].listingId` e não traz
 * o `confirmationCode` (o `unifiedId` não é o mesmo): esse vem do GET
 * /v1/reservations-v3 por ids, 10 de cada vez.
 *
 * Devolve as reservas no formato antigo, para `snapshotFromReservation` não
 * mudar.
 */
import { isDirectSource } from "./folio-guard";
import { legacyShapeFromV3 } from "./guesty-reservation-v3";

export type GuestyGet = (endpoint: string, query?: Record<string, string | number | string[] | undefined>) => Promise<any>;

export interface FolioFares {
  fareAccommodation: number | null;
  fareCleaning: number | null;
  hostPayout: number | null;
}

const FOLIO_FIELDS = "rawAccommodationFare,rawCleaningFee,hostPayout";
const SEARCH_PAGE = 100;
const SEARCH_MAX_PAGES = 60;

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function idOf(r: any): string {
  return String(r?._id ?? r?.reservationId ?? "");
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Alojamento, limpeza e payout por reserva (overview do guest folio, 200 por pedido). Lança se o pedido falhar. */
export async function folioFaresV3(get: GuestyGet, ids: string[]): Promise<Map<string, FolioFares>> {
  const out = new Map<string, FolioFares>();
  for (const chunk of chunks(ids, 200)) {
    const data = await get("/v1/guest-folio/overview", { reservationIds: chunk.join(","), fields: FOLIO_FIELDS });
    if (!Array.isArray(data?.results)) throw new Error("guest-folio/overview sem results");
    for (const r of data.results) {
      const id = idOf(r);
      if (!id) continue;
      out.set(id, {
        fareAccommodation: num(r.rawAccommodationFare),
        fareCleaning: num(r.rawCleaningFee),
        hostPayout: num(r.hostPayout),
      });
    }
  }
  return out;
}

/** Códigos de confirmação (GET /v1/reservations-v3, 10 ids por pedido). Só servem para os emails: uma falha deixa-os em branco. */
export async function confirmationCodesV3(get: GuestyGet, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const chunk of chunks(ids, 10)) {
    try {
      const data = await get("/v1/reservations-v3", { "reservationIds[]": chunk });
      const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
      for (const r of list) {
        if (idOf(r) && typeof r?.confirmationCode === "string") out.set(idOf(r), r.confirmationCode);
      }
    } catch (err: any) {
      console.warn(`[FolioGuard] codigos de confirmacao por ler (${chunk.length} reservas): ${err?.message || err}`);
    }
  }
  return out;
}

/** Uma linha da pesquisa v3 no formato antigo (sem `money`). */
export function reservationFromSearchV3(v: any): any {
  const stays: any[] = Array.isArray(v?.stay) ? v.stay : [];
  const first = stays[0] ?? {};
  const last = stays[stays.length - 1] ?? first;
  return {
    _id: idOf(v),
    confirmationCode: typeof v?.confirmationCode === "string" ? v.confirmationCode : "",
    source: v?.source ?? "",
    status: v?.status ?? "",
    listingId: first.listingId ?? first.unitId ?? v?.listingId ?? "",
    checkInDateLocalized: first.checkInDateLocalized ?? v?.checkInDateLocalized,
    checkOutDateLocalized: last.checkOutDateLocalized ?? v?.checkOutDateLocalized,
    checkIn: first.checkIn ?? v?.checkIn,
    checkOut: last.checkOut ?? v?.checkOut,
    createdAt: v?.createdAt ?? null,
    notes: v?.notes && typeof v.notes === "object" ? v.notes : {},
  };
}

function moneyFrom(payments: any, fares: FolioFares | undefined): any {
  return {
    fareAccommodation: fares?.fareAccommodation ?? null,
    fareCleaning: fares?.fareCleaning ?? null,
    hostPayout: num(payments?.hostPayout) ?? fares?.hostPayout ?? null,
    totalPaid: payments?.totalPaid,
    balanceDue: payments?.balanceDue,
    payments: Array.isArray(payments?.payments) ? payments.payments : [],
  };
}

function isPaymentsObject(p: any): boolean {
  return !!p && typeof p === "object" && !Array.isArray(p);
}

/**
 * Uma reserva com o dinheiro, para o webhook e o fim do settle. Lança se
 * faltar alguma das três leituras: sem tarifas uma base gravada ficava sem
 * nada com que comparar.
 */
export async function fetchFolioReservationV3(get: GuestyGet, reservationId: string): Promise<any> {
  const [list, payments, fares] = await Promise.all([
    get("/v1/reservations-v3", { "reservationIds[]": reservationId }),
    get("/v1/payments", { reservationId }),
    folioFaresV3(get, [reservationId]),
  ]);
  const rows: any[] = Array.isArray(list) ? list : Array.isArray(list?.results) ? list.results : [];
  const v3 = rows.find((r) => idOf(r) === reservationId);
  if (!v3) throw new Error(`reserva ${reservationId} nao veio no reservations-v3`);
  if (!isPaymentsObject(payments)) throw new Error(`GET /v1/payments sem objeto para ${reservationId}`);
  const out = legacyShapeFromV3(v3, payments);
  out.source = v3.source ?? "";
  out.createdAt = v3.createdAt ?? null;
  out.money = moneyFrom(payments, fares.get(reservationId));
  return out;
}

/**
 * Todas as reservas com saída a partir de `checkOutFrom`. As de venda direta
 * vêm com o dinheiro (tarifas do folio + pagamentos, um pedido por reserva,
 * devagar); as outras sem ele, porque o folio-guard só olha para as diretas.
 * Uma direta cujos pagamentos não se leiam fica de fora: sem eles parecia
 * "por pagar" e dava alerta falso.
 */
export async function listFolioReservationsV3(
  get: GuestyGet,
  checkOutFrom: string,
  opts: { pauseMs?: number } = {},
): Promise<any[]> {
  const found: any[] = [];
  for (let page = 0; page < SEARCH_MAX_PAGES; page++) {
    const data = await get("/v1/reservations-v3/search", {
      "filter[checkOut][gte]": checkOutFrom,
      limit: SEARCH_PAGE,
      skip: page * SEARCH_PAGE,
    });
    const results = data?.results;
    if (!Array.isArray(results)) throw new Error("reservations-v3/search sem results");
    found.push(...results);
    const more = typeof data?.pagination?.hasMore === "boolean" ? data.pagination.hasMore : results.length === SEARCH_PAGE;
    if (!more || results.length === 0) break;
  }

  const rows = found.map(reservationFromSearchV3).filter((r) => r._id);
  const direct = rows.filter((r) => isDirectSource(r.source));
  const ids = direct.map((r) => r._id);
  const [codes, fares] = await Promise.all([confirmationCodesV3(get, ids), folioFaresV3(get, ids)]);

  const out = rows.filter((r) => !isDirectSource(r.source));
  let skipped = 0;
  for (const r of direct) {
    const payments = await get("/v1/payments", { reservationId: r._id }).catch(() => null);
    if (isPaymentsObject(payments)) {
      out.push({ ...r, confirmationCode: codes.get(r._id) ?? r.confirmationCode, money: moneyFrom(payments, fares.get(r._id)) });
    } else {
      skipped++;
    }
    if (opts.pauseMs) await new Promise((ok) => setTimeout(ok, opts.pauseMs));
  }
  if (skipped) console.warn(`[FolioGuard] ${skipped} reserva(s) direta(s) sem pagamentos legiveis: ficam para a proxima ronda`);
  return out;
}
