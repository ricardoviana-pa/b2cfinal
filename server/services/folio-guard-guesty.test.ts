import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/guesty", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/guesty")>();
  return { ...actual, guestyClient: { request: vi.fn() } };
});

import {
  confirmationCodesV3,
  fetchFolioReservationV3,
  folioFaresV3,
  listFolioReservationsV3,
  reservationFromSearchV3,
  type GuestyGet,
} from "./folio-guard-guesty";
import { snapshotFromReservation } from "./folio-guard";

const PI_NOTE = "Stripe external payment (EUR) — PaymentIntent: pi_abc";

/** A mesma reserva como a listagem antiga a devolvia (com money). */
const legacy = {
  _id: "res1",
  confirmationCode: "GY-TEST1",
  source: "website-checkout",
  status: "confirmed",
  listingId: "L1",
  checkInDateLocalized: "2026-12-20",
  checkOutDateLocalized: "2026-12-26",
  createdAt: "2026-11-28T12:38:00.000Z",
  notes: { other: "Checkout 2.0: pagamento unico" },
  money: {
    fareAccommodation: 2421,
    fareCleaning: 345.17,
    hostPayout: 2766.17,
    totalPaid: 2766.17,
    balanceDue: 0,
    payments: [{ amount: 2766.17, status: "SUCCEEDED", note: PI_NOTE }],
  },
};

/** E pelos endpoints novos (formas vistas em produção a 8 dez 2026). */
const searchRow = (over: Record<string, any> = {}) => ({
  reservationId: "res1",
  status: "confirmed",
  source: "website-checkout",
  createdAt: "2026-11-28T12:38:00.000Z",
  checkInDateLocalized: "2026-12-20",
  checkOutDateLocalized: "2026-12-26",
  unifiedId: "x1234567",
  notes: { other: "Checkout 2.0: pagamento unico" },
  stay: [{ listingId: "L1", checkInDateLocalized: "2026-12-20", checkOutDateLocalized: "2026-12-26" }],
  ...over,
});
const payments = {
  balanceDue: 0,
  totalPaid: 2766.17,
  totalRefunded: 0,
  hostPayout: 2766.17,
  currency: "EUR",
  payments: [{ amount: 2766.17, status: "SUCCEEDED", note: PI_NOTE }],
};
const overview = { reservationId: "res1", rawAccommodationFare: 2421, rawCleaningFee: 345.17, hostPayout: 2766.17 };

function fakeGuesty(routes: Record<string, (q: any) => any>): GuestyGet & { calls: Array<[string, any]> } {
  const calls: Array<[string, any]> = [];
  const fn = (async (endpoint: string, query?: any) => {
    calls.push([endpoint, query]);
    const route = routes[endpoint];
    if (!route) throw new Error(`sem rota ${endpoint}`);
    return route(query);
  }) as GuestyGet & { calls: Array<[string, any]> };
  fn.calls = calls;
  return fn;
}

describe("listFolioReservationsV3", () => {
  it("dá o mesmo retrato que a listagem antiga (o folio-guard não muda nada)", async () => {
    const get = fakeGuesty({
      "/v1/reservations-v3/search": () => ({ results: [searchRow()], pagination: { hasMore: false } }),
      "/v1/reservations-v3": () => [{ _id: "res1", confirmationCode: "GY-TEST1" }],
      "/v1/guest-folio/overview": () => ({ results: [overview] }),
      "/v1/payments": () => payments,
    });
    const [row] = await listFolioReservationsV3(get, "2026-10-24");
    expect(snapshotFromReservation(row)).toEqual(snapshotFromReservation(legacy));
  });

  it("pagina até hasMore=false, com o filtro da data de saída", async () => {
    const page = (n: number, start: number) =>
      Array.from({ length: n }, (_, i) => searchRow({ reservationId: `r${start + i}`, source: "airbnb2" }));
    let calls = 0;
    const get = fakeGuesty({
      "/v1/reservations-v3/search": (q) => {
        calls++;
        return q.skip === 0
          ? { results: page(100, 0), pagination: { hasMore: true } }
          : { results: page(46, 100), pagination: { hasMore: false } };
      },
      "/v1/reservations-v3": () => [],
      "/v1/guest-folio/overview": () => ({ results: [] }),
    });
    const rows = await listFolioReservationsV3(get, "2026-10-24");
    expect(calls).toBe(2);
    expect(rows).toHaveLength(146);
    expect(get.calls[0]).toEqual(["/v1/reservations-v3/search", { "filter[checkOut][gte]": "2026-10-24", limit: 100, skip: 0 }]);
  });

  it("só lê o dinheiro das diretas; as outras seguem sem ele", async () => {
    const get = fakeGuesty({
      "/v1/reservations-v3/search": () => ({
        results: [searchRow(), searchRow({ reservationId: "air1", source: "airbnb2" })],
        pagination: { hasMore: false },
      }),
      "/v1/reservations-v3": () => [],
      "/v1/guest-folio/overview": (q) => {
        expect(q).toEqual({ reservationIds: "res1", fields: "rawAccommodationFare,rawCleaningFee,hostPayout" });
        return { results: [overview] };
      },
      "/v1/payments": (q) => {
        expect(q).toEqual({ reservationId: "res1" });
        return payments;
      },
    });
    const rows = await listFolioReservationsV3(get, "2026-10-24");
    expect(rows.find((r) => r._id === "air1")?.money).toBeUndefined();
    expect(rows.find((r) => r._id === "res1")?.money.totalPaid).toBe(2766.17);
  });

  it("uma direta sem pagamentos legíveis fica de fora (não dá alerta falso de 'por pagar')", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const get = fakeGuesty({
      "/v1/reservations-v3/search": () => ({ results: [searchRow()], pagination: { hasMore: false } }),
      "/v1/reservations-v3": () => [],
      "/v1/guest-folio/overview": () => ({ results: [overview] }),
      "/v1/payments": () => {
        throw new Error("503");
      },
    });
    expect(await listFolioReservationsV3(get, "2026-10-24")).toEqual([]);
  });

  it("pesquisa sem results: lança (quem chama vai ao endpoint antigo)", async () => {
    const get = fakeGuesty({ "/v1/reservations-v3/search": () => ({ error: "x" }) });
    await expect(listFolioReservationsV3(get, "2026-10-24")).rejects.toThrow();
  });

  it("overview em falha: lança (sem tarifas não há comparação)", async () => {
    const get = fakeGuesty({
      "/v1/reservations-v3/search": () => ({ results: [searchRow()], pagination: { hasMore: false } }),
      "/v1/reservations-v3": () => [],
      "/v1/guest-folio/overview": () => {
        throw new Error("400");
      },
    });
    await expect(listFolioReservationsV3(get, "2026-10-24")).rejects.toThrow();
  });
});

describe("fetchFolioReservationV3", () => {
  it("junta reserva, pagamentos e folio no formato antigo", async () => {
    const get = fakeGuesty({
      "/v1/reservations-v3": (q) => {
        expect(q).toEqual({ "reservationIds[]": "res1" });
        return [{ _id: "res1", confirmationCode: "GY-TEST1", ...searchRow(), stay: [{ unitId: "L1", checkInDateLocalized: "2026-12-20", checkOutDateLocalized: "2026-12-26" }] }];
      },
      "/v1/payments": () => payments,
      "/v1/guest-folio/overview": () => ({ results: [overview] }),
    });
    const r = await fetchFolioReservationV3(get, "res1");
    expect(snapshotFromReservation(r)).toEqual(snapshotFromReservation(legacy));
  });

  it("reserva que não vem: lança", async () => {
    const get = fakeGuesty({
      "/v1/reservations-v3": () => [],
      "/v1/payments": () => payments,
      "/v1/guest-folio/overview": () => ({ results: [overview] }),
    });
    await expect(fetchFolioReservationV3(get, "res1")).rejects.toThrow(/nao veio/);
  });
});

describe("peças", () => {
  it("códigos de 10 em 10, pelo reservationIds[] repetido; uma falha deixa-os em branco", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ids = Array.from({ length: 23 }, (_, i) => `r${i}`);
    let n = 0;
    const get = fakeGuesty({
      "/v1/reservations-v3": (q) => {
        n++;
        if (n === 2) throw new Error("500");
        return q["reservationIds[]"].map((id: string) => ({ _id: id, confirmationCode: `GY-${id}` }));
      },
    });
    const codes = await confirmationCodesV3(get, ids);
    expect(get.calls.map(([, q]) => q["reservationIds[]"].length)).toEqual([10, 10, 3]);
    expect(codes.size).toBe(13);
    expect(codes.get("r0")).toBe("GY-r0");
  });

  it("overview de 200 em 200", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `r${i}`);
    const get = fakeGuesty({ "/v1/guest-folio/overview": () => ({ results: [] }) });
    await folioFaresV3(get, ids);
    expect(get.calls.map(([, q]) => q.reservationIds.split(",").length)).toEqual([200, 50]);
  });

  it("a casa da pesquisa vem em stay[0].listingId", () => {
    expect(reservationFromSearchV3(searchRow()).listingId).toBe("L1");
  });
});
