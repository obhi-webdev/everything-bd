import OrderRiskBadge from "./OrderRiskBadge";
import { printOrderInvoice } from "./orderInvoice";
import "./premiumOrderInvoice.css";
import "./adminDangerActions.css";
import { useEffect, useState } from "react";
import { orderApi } from "./orderApi";
import "./order-manager.css";
import "./mobileOrdersApp.css";

const statuses = [
  "", "pending", "confirmed", "processing",
  "shipped", "delivered", "cancelled", "returned"
];

const money = value =>
  `৳${Number(value ?? 0).toLocaleString("en-BD")}`;

export default function OrderManager({ token }) {
  const [orders, setOrders] = useState([]);
  const [mobileSearch, setMobileSearch] = useState("");
  const [showTrash, setShowTrash] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [nextStatus, setNextStatus] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);

  const transitions = {
    pending: ["confirmed", "cancelled"],
    confirmed: ["processing", "cancelled"],
    processing: ["shipped", "cancelled"],
    shipped: ["delivered"],
    delivered: [],
    cancelled: [],
    returned: []
  };


  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(() => {
        if (active) {
          setLoading(true);
          setError("");
        }

        return orderApi.list(token, page, status, showTrash);
      })
      .then(result => {
        if (!active) return;
        setOrders(result.data || []);
        setPagination(result.pagination || {});
      })
      .catch(err => {
        if (!active) return;
        setOrders([]);
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [token, page, status, showTrash, refresh]);


  async function changeOrderStatus() {
    if (!selected || !nextStatus || savingStatus) return;

    if (nextStatus === "cancelled" &&
        !window.confirm("Cancel order and restore stock?")) {
      return;
    }

    setSavingStatus(true);
    setError("");

    try {
      const result = await orderApi.updateStatus(
        token, selected._id, nextStatus
      );

      setSelected(result.data);
      setNextStatus("");
      setRefresh(value => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStatus(false);
    }
  }

  async function cancelSelectedOrder() {
    if (!selected || savingStatus) return;

    const allowed = ["pending", "confirmed", "processing"];
    if (!allowed.includes(selected.orderStatus)) return;

    if (!window.confirm(
      `Cancel order ${selected.orderNumber}? Stock will be restored.`
    )) return;

    setSavingStatus(true);
    setError("");

    try {
      const result = await orderApi.updateStatus(
        token, selected._id, "cancelled"
      );
      setSelected(result.data);
      setNextStatus("");
      setRefresh(value => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStatus(false);
    }
  }

  async function archiveSelectedOrder() {
    if (!selected || deleting || savingStatus) return;

    const entered = window.prompt(
      `To move this order to Trash, type ${selected.orderNumber}`
    );

    if (entered === null) return;

    if (entered.trim() !== selected.orderNumber) {
      setError("Order number does not match.");
      return;
    }

    setDeleting(true);
    setError("");

    try {
      await orderApi.archive(
        token, selected._id, selected.orderNumber
      );
      setSelected(null);
      setRefresh(value => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  async function restoreSelectedOrder() {
    if (!selected || deleting) return;
    if (!window.confirm("Restore this order from Trash?")) return;

    setDeleting(true);
    setError("");

    try {
      await orderApi.restore(token, selected._id);
      setSelected(null);
      setRefresh(value => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  async function viewOrder(id) {
    try {
      setError("");
      const result = await orderApi.details(token, id);
      setSelected(result.data);
      setNextStatus("");
    } catch (err) {
      setError(err.message);
    }
  }

  const mobileOrders = orders.filter(order => {
    const query = mobileSearch.trim().toLowerCase();
    if (!query) return true;

    return [
      order.orderNumber,
      order.customer?.name,
      order.customer?.phone
    ].some(value =>
      String(value ?? "").toLowerCase().includes(query)
    );
  });

  const mobileCounts = {
    pending: orders.filter(
      order => order.orderStatus === "pending"
    ).length,
    confirmed: orders.filter(
      order => order.orderStatus === "confirmed"
    ).length,
    delivered: orders.filter(
      order => order.orderStatus === "delivered"
    ).length
  };

  return (
    <section className="ebd-orders">
      <div className="ebd-mobile-orders-app">
        <div className="ebd-mo-heading">
          <div>
            <span className="ebd-mo-eyebrow">
              EVERYTHINGBD ADMIN
            </span>
            <h2>{showTrash ? "Order Trash" : "Orders"}</h2>
            <p>Manage customer orders</p>
          </div>
          <span className="ebd-mo-heading-icon" aria-hidden="true">
            ▣
          </span>
        </div>

        <div className="ebd-mo-stats">
          {[
            {
              label: "Orders on page",
              value: orders.length,
              icon: "▤"
            },
            {
              label: "Pending on page",
              value: mobileCounts.pending,
              icon: "◷"
            },
            {
              label: "Confirmed on page",
              value: mobileCounts.confirmed,
              icon: "✓"
            },
            {
              label: "Delivered on page",
              value: mobileCounts.delivered,
              icon: "▣"
            }
          ].map(item => (
            <div className="ebd-mo-stat" key={item.label}>
              <span className="ebd-mo-stat-icon">
                {item.icon}
              </span>
              <strong>{item.value}</strong>
              <small>{item.label}</small>
            </div>
          ))}
        </div>

        <div className="ebd-mo-tools">
          <input
            type="search"
            aria-label="Search loaded orders"
            placeholder="Search Order ID, Name or Phone"
            value={mobileSearch}
            onChange={event =>
              setMobileSearch(event.target.value)
            }
          />

          <select
            aria-label="Filter orders by status"
            value={status}
            onChange={event => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            {statuses.map(value => (
              <option key={value} value={value}>
                {value || "All Statuses"}
              </option>
            ))}
          </select>
        </div>

        <div className="ebd-mo-section-heading">
          <h3>Recent Orders</h3>
          <span>{pagination.total ?? 0} total</span>
        </div>

        <div className="ebd-mo-actions">
          <button
            type="button"
            onClick={() => {
              setShowTrash(value => !value);
              setPage(1);
              setStatus("");
              setSelected(null);
              setMobileSearch("");
            }}
          >
            {showTrash ? "All Orders" : "View Trash"}
          </button>

          <button
            type="button"
            onClick={() => setRefresh(v => v + 1)}
          >
            Refresh
          </button>
        </div>

        {error && (
          <p className="ebd-orders-error" role="alert">
            {error}
          </p>
        )}

        {loading && <p>Loading orders...</p>}

        <div className="ebd-mo-list">
          {mobileOrders.map(order => (
            <article
              className="ebd-mo-order-card"
              key={order._id}
            >
              <div className="ebd-mo-card-top">
                <strong>{order.orderNumber}</strong>
                <span className={
                  "ebd-mo-status ebd-mo-status-" +
                  order.orderStatus
                }>
                  {order.orderStatus}
                </span>
              </div>

              <div className="ebd-mo-customer">
                <strong>
                  {order.customer?.name || "Customer"}
                </strong>
                <span>
                  {order.customer?.phone || "No phone"}
                </span>
              </div>

              <div className="ebd-mo-card-meta">
                <span>
                  {new Date(
                    order.createdAt
                  ).toLocaleDateString("en-BD")}
                </span>
                <span>
                  Payment: {order.paymentStatus}
                </span>
              </div>

              <div className="ebd-risk-mobile">
                <OrderRiskBadge fraud={order.fraud} />
              </div>

              <div className="ebd-mo-card-bottom">
                <strong>{money(order.total)}</strong>
                <button
                  type="button"
                  onClick={() => viewOrder(order._id)}
                >
                  View Details
                </button>
              </div>
            </article>
          ))}

          {!loading && mobileOrders.length === 0 && (
            <p className="ebd-mo-empty">
              No matching orders found.
            </p>
          )}
        </div>

        <div className="ebd-mo-pagination">
          <button
            disabled={loading || page <= 1}
            onClick={() => setPage(p => p - 1)}
          >
            Previous
          </button>

          <span>
            Page {page} of {pagination.totalPages || 1}
          </span>

          <button
            disabled={
              loading ||
              page >= (pagination.totalPages || 1)
            }
            onClick={() => setPage(p => p + 1)}
          >
            Next
          </button>
        </div>
      </div>
      <div className="ebd-orders-header">
        <div>
          <h2>{showTrash ? "Order Trash" : "Customer Orders"}</h2>
          <p>Review your EverythingBD orders.</p>
        </div>
        <div className="ebd-order-toolbar">
          <button
            type="button"
            onClick={() => {
              setShowTrash(value => !value);
              setPage(1);
              setStatus("");
              setSelected(null);
            }}
          >
            {showTrash ? "All Orders" : "View Trash"}
          </button>
          <button
            type="button"
            onClick={() => setRefresh(v => v + 1)}
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="ebd-orders-filter">
        <label htmlFor="ebd-status">Order Status</label>
        <select id="ebd-status" value={status}
          onChange={e => {
            setStatus(e.target.value);
            setPage(1);
          }}>
          {statuses.map(value => (
            <option key={value} value={value}>
              {value || "All Orders"}
            </option>
          ))}
        </select>
        <span>{pagination.total ?? 0} orders</span>
      </div>

      {error && <p className="ebd-orders-error" role="alert">{error}</p>}
      {loading && <p>Loading orders...</p>}

      <div className="ebd-orders-table-wrap">
        <table className="ebd-orders-table">
          <thead>
            <tr>
              <th>Order Number</th>
              <th>Customer</th>
              <th>Date</th>
              <th>Amount</th>
              <th>Payment</th>
              <th>Status</th>
              <th>Fraud Risk</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {orders.map(order => (
              <tr key={order._id}>
                <td>{order.orderNumber}</td>
                <td>
                  <strong>{order.customer?.name}</strong>
                  <small>{order.customer?.phone}</small>
                </td>
                <td>{new Date(order.createdAt).toLocaleDateString("en-BD")}</td>
                <td>{money(order.total)}</td>
                <td>{order.paymentStatus}</td>
                <td>
                  <span className="ebd-status">
                    {order.orderStatus}
                  </span>
                </td>
                <td>
                  <OrderRiskBadge fraud={order.fraud} />
                </td>
                <td>
                  <button onClick={() => viewOrder(order._id)}>
                    View
                  </button>
                </td>
              </tr>
            ))}
            {!loading && orders.length === 0 && (
              <tr>
                <td colSpan="8" className="ebd-orders-empty">
                  No orders found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="ebd-orders-pages">
        <button disabled={loading || page <= 1}
          onClick={() => setPage(p => p - 1)}>
          Previous
        </button>
        <span>Page {page} of {pagination.totalPages || 1}</span>
        <button
          disabled={loading || page >= (pagination.totalPages || 1)}
          onClick={() => setPage(p => p + 1)}>
          Next
        </button>
      </div>

      {selected && (
        <div className="ebd-order-backdrop"
          onClick={() => setSelected(null)}>
          <div className="ebd-order-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Order details"
            onClick={e => e.stopPropagation()}>
            <div className="ebd-orders-header">
              <h2>{selected.orderNumber}</h2>
              <button onClick={() => setSelected(null)}>Close</button>
            </div>

            <div className="ebd-order-action-bar">
              <button
                type="button"
                className="ebd-invoice-button"
                onClick={() => printOrderInvoice(selected)}
              >
                Print / Save Invoice
              </button>

              {selected.archivedAt ? (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={restoreSelectedOrder}
                >
                  {deleting ? "Restoring..." : "Restore Order"}
                </button>
              ) : (
                <button
                  type="button"
                  className="ebd-order-trash-button"
                  disabled={
                    deleting ||
                    savingStatus ||
                    !["cancelled", "returned", "delivered"]
                      .includes(selected.orderStatus)
                  }
                  onClick={archiveSelectedOrder}
                  title="Available for cancelled, returned or delivered orders"
                >
                  {deleting ? "Moving..." : "Move to Trash"}
                </button>
              )}
            </div>

            <p><b>Customer:</b> {selected.customer?.name}</p>
            <p><b>Phone:</b> {selected.customer?.phone}</p>
            <p><b>District:</b> {selected.shippingAddress?.district}</p>
            <p><b>Area:</b> {selected.shippingAddress?.area}</p>
            <p><b>Address:</b> {selected.shippingAddress?.address}</p>
            <p><b>Status:</b> {selected.orderStatus}</p>

            <div className="ebd-order-risk-panel">

              <h3>Fraud Protection</h3>

              <OrderRiskBadge fraud={selected.fraud} />

              {selected.fraud?.version > 0 && (
                <>
                  <p>
                    Review:{" "}
                    <b>{selected.fraud.reviewStatus}</b>
                  </p>

                  {(selected.fraud.reasons || [])
                    .map(reason => (
                      <p key={reason.code}>
                        {reason.description}
                        {" ("}
                        {reason.points > 0 ? "+" : ""}
                        {reason.points}
                        {")"}
                      </p>
                    ))}

                  {selected.fraud.requiresReview &&
                    selected.fraud.reviewStatus !== "approved" && (
                      <p className="ebd-risk-warning">
                        Approval required. Open Fraud
                        Protection to review this order.
                      </p>
                    )}

                  {selected.fraud.reviewNote && (
                    <p>
                      <b>Review note:</b>{" "}
                      {selected.fraud.reviewNote}
                    </p>
                  )}
                </>
              )}

            </div>
            {!selected.archivedAt &&
              ["pending", "confirmed", "processing"].includes(
                selected.orderStatus
              ) && (
              <button
                type="button"
                className="ebd-admin-cancel-order"
                disabled={savingStatus}
                onClick={cancelSelectedOrder}
              >
                {savingStatus ? "Processing..." : "Cancel Order"}
              </button>
            )}

            {!selected.archivedAt && (
            <div className="ebd-status-editor">
              <h3>Update Order Status</h3>

              <select
                value={nextStatus}
                onChange={e => setNextStatus(e.target.value)}
              >
                <option value="">Select next status</option>
                {(transitions[selected.orderStatus] || [])
                  .filter(value =>
                    !selected.fraud?.requiresReview ||
                    selected.fraud?.reviewStatus === "approved" ||
                    !["confirmed", "processing", "shipped"]
                      .includes(value)
                  )
                  .map(value => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={!nextStatus || savingStatus}
                onClick={changeOrderStatus}
              >
                {savingStatus ? "Updating..." : "Update Status"}
              </button>

              {error && <p role="alert">{error}</p>}
            </div>
            )}

            <p><b>Payment:</b> {selected.paymentStatus}</p>
            <p><b>Note:</b> {selected.customerNote || "None"}</p>

            <h3>Products</h3>
            {(selected.items || []).map((item, index) => (
              <div className="ebd-order-line" key={index}>
                <span>
                  {item.name}
                  {item.size ? ` — Size: ${item.size}` : ""}
                  {" × "}{item.quantity}
                </span>
                <b>{money(item.subtotal)}</b>
              </div>
            ))}

            <div className="ebd-order-line">
              <span>Subtotal</span>
              <b>{money(selected.subtotal)}</b>
            </div>
            <div className="ebd-order-line">
              <span>Delivery Charge</span>
              <b>{money(selected.deliveryCharge)}</b>
            </div>
            <div className="ebd-order-line ebd-order-total">
              <span>Total</span>
              <b>{money(selected.total)}</b>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
