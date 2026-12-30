import {
  database,
  put,
  all,
  assert,
  id,
  now,
  txn,
} from "../../shared/runtime.mjs";
import { lab4, initOutbox, enqueue, emit, dispatch } from "../../communication/outbox.mjs";
import { publishEvent } from "../../communication/kafka.mjs";
import { publishShipment } from "../../communication/rabbitmq.mjs";

let db;
export function start() {
  db = database("payments");
  initOutbox(db);
  dispatch(db, "rabbitmq", publishShipment);
  dispatch(db, "kafka", publishEvent);
}
export const byUser = userId => all(db).filter(x => x.userId === userId);
export const allPayments = () => all(db).filter(x => x.orderId);
export const byOrder = orderId => all(db).find(x => x.orderId === orderId);
export function change(orderId, action, b) {
  let existing = all(db).find((x) => x.orderId === orderId);
  if (action === "refund") {
    if (existing && existing.status === "SUCCESS") {
      txn(db, () => {
        put(db, { ...existing, status: "REFUNDED" });
        emit(db, "payment.refunded", "payments", existing.orderId, { amount: existing.amount });
      });
    }
    return { success: true };
  }
  assert(
    b.order?.id === orderId && ["CARD", "CASH"].includes(b.method),
    "Invalid payment",
  );
  if (existing) {
    assert(existing.status === "SUCCESS", "Payment already refunded", 409);
    return existing;
  }
  const payment = {
    id: id(),
    orderId: orderId,
    userId: b.order.userId,
    amount: b.order.total,
    method: b.method,
    status: "SUCCESS",
    createdAt: now(),
  };
  return txn(db, () => {
    put(db, payment);
    if (lab4) {
      const { id: orderId, userId, customer } = b.order;
      enqueue(db, "rabbitmq", {
        type: "shipment.prepare", version: 1, messageId: payment.id,
        order: { id: orderId, userId, customer, status: "PAID" },
      });
      emit(db, "payment.captured", "payments", orderId, { amount: payment.amount });
    }
    return payment;
  });
}
