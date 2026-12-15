import { db } from '../db/index.js';
import { HttpError } from '../utils/httpError.js';

/**
 * Order life cycle:
 *
 *   pending  -> waits in Admin for approval (skipped when approval is turned off)
 *   new      -> approved, shown on the kitchen board
 *   preparing -> ready -> served
 *   cancelled (guest or staff, before the food is ready)
 */
export const OPEN_STATUSES = ['pending', 'new', 'preparing', 'ready'];
/** Orders the restaurant has accepted. These count as sales. */
export const ACCEPTED_STATUSES = ['new', 'preparing', 'ready', 'served'];

/** Which status an order may move to from each status. */
const TRANSITIONS = {
  pending: ['new', 'cancelled'],
  new: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served'],
  served: [],
  cancelled: [],
};

/**
 * Create an order. Prices and tax are always calculated here from the menu in the
 * database, never taken from the browser.
 */
export function createOrder({ table, items, note, pay }) {
  return db.transaction((data) => {
    if (table > data.settings.tables) throw new HttpError(400, `Table ${table} does not exist`);

    const menu = new Map(data.menu.map((m) => [m.id, m]));
    const qtyById = new Map();
    for (const { id, qty } of items) qtyById.set(id, (qtyById.get(id) ?? 0) + qty);

    const lines = [];
    for (const [id, qty] of qtyById) {
      const dish = menu.get(id);
      if (!dish) throw new HttpError(400, 'One of the dishes is no longer on the menu');
      if (!dish.avail) throw new HttpError(409, `${dish.name} is sold out`);
      if (qty > 50) throw new HttpError(400, 'Too many of one dish');
      lines.push({ id: dish.id, name: dish.name, price: dish.price, qty });
    }

    const sub = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
    const tax = Math.round((sub * data.settings.tax) / 100);
    const now = Date.now();
    data.meta.seq += 1;
    const order = {
      id: data.meta.seq,
      table,
      items: lines,
      note,
      pay,
      sub,
      tax,
      total: sub + tax,
      // Older databases have no requireApproval setting: treat that as "on".
      status: data.settings.requireApproval === false ? 'new' : 'pending',
      createdAt: now,
      updatedAt: now,
    };
    data.orders.push(order);
    return order;
  });
}

/** Move an order to a new status if the change is allowed. */
export function changeStatus(id, status, { onlyIf } = {}) {
  return db.transaction((data) => {
    const order = data.orders.find((o) => o.id === id);
    if (!order) throw new HttpError(404, 'Order not found');
    if (onlyIf && !onlyIf(order)) throw new HttpError(403, 'You cannot change this order');
    if (!TRANSITIONS[order.status].includes(status)) {
      throw new HttpError(409, `An order that is ${order.status} cannot become ${status}`);
    }
    order.status = status;
    order.updatedAt = Date.now();
    return order;
  });
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Numbers for the admin overview. */
export function overview() {
  const orders = db.collection('orders');
  const today = orders.filter((o) => o.createdAt >= startOfToday() && ACCEPTED_STATUSES.includes(o.status));
  const revenue = today.reduce((sum, o) => sum + o.total, 0);

  const counts = new Map();
  for (const o of today) for (const i of o.items) counts.set(i.name, (counts.get(i.name) ?? 0) + i.qty);
  const bestSellers = [...counts]
    .map(([name, qty]) => ({ name, qty }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 6);

  return {
    ordersToday: today.length,
    revenueToday: revenue,
    averageOrder: today.length ? Math.round(revenue / today.length) : 0,
    pendingApproval: orders.filter((o) => o.status === 'pending').length,
    openNow: orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status)).length,
    bestSellers,
  };
}
