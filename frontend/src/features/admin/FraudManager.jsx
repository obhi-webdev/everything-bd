import BlacklistManager from "./BlacklistManager";
import { useEffect, useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  ChevronLeft,
  ChevronRight
} from "lucide-react";

import "./fraudManager.css";

const API = import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api";

const money = value =>
  `৳${Number(value || 0).toLocaleString("en-BD")}`;

async function request(token, path, options = {}) {

  const response = await fetch(
    `${API}/admin/orders/fraud${path}`,
    {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      }
    }
  );

  const result = await response.json();

  if (!response.ok || result.success === false) {
    throw new Error(
      result.message || "Fraud request failed"
    );
  }

  return result;

}

export default function FraudManager({ token }) {

  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState({});
  const [pagination, setPagination] = useState({});
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");

  useEffect(() => {

    let active = true;

    const controller = new AbortController();

    setLoading(true);
    setError("");

    request(
      token,
      `/monitor?page=${page}&level=${encodeURIComponent(level)}`,
      { signal: controller.signal }
    )
      .then(result => {

        if (!active) return;

        setOrders(result.data || []);
        setStats(result.statistics || {});
        setPagination(result.pagination || {});

      })
      .catch(err => {

        if (!active) return;

        setOrders([]);
        setStats({});
        setPagination({});
        setError(err.message);

      })
      .finally(() => {

        if (active) setLoading(false);

      });

    return () => {
      active = false;
      controller.abort();
    };

  }, [token, page, level, refresh]);


  async function review(decision) {

    if (!selected || saving) return;

    if (note.trim().length < 3) {
      setError("Enter a verification note.");
      return;
    }

    if (!window.confirm(
      `Confirm fraud review: ${decision}?`
    )) return;

    setSaving(true);
    setError("");

    try {

      const result = await request(
        token,
        `/${selected._id}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            decision,
            note: note.trim()
          })
        }
      );

      setSelected(result.data);
      setNote("");
      setRefresh(value => value + 1);

    } catch (err) {

      setError(err.message);

    } finally {

      setSaving(false);

    }

  }

  const cards = [
    ["Assessed Orders", stats.assessed],
    ["Low Risk", stats.low],
    ["Medium Risk", stats.medium],
    ["High & Critical",
      (stats.high || 0) +
      (stats.critical || 0)],
    ["Awaiting Review", stats.awaitingReview],
    ["Unassessed", stats.unassessed]
  ];

  return (

    <section className="ebd-fraud">
      <BlacklistManager token={token} />

      <header className="ebd-fr-header">

        <div>
          <small>ORDER SECURITY</small>
          <h2>
            <ShieldCheck size={25}/>
            Fraud Protection
          </h2>
          <p>
            Identify suspicious orders and verify customers.
          </p>
        </div>

        <button
          disabled={loading || saving}
          onClick={() => setRefresh(v => v + 1)}
        >
          <RefreshCw size={16}/>
          Refresh
        </button>

      </header>

      <div className="ebd-fr-stats">

        {cards.map(([label, value]) => (

          <div className="ebd-fr-stat" key={label}>
            <small>{label}</small>
            <strong>
              {loading ? "—" : value ?? "—"}
            </strong>
          </div>

        ))}

      </div>

      <div className="ebd-fr-toolbar">

        <select
          aria-label="Filter fraud risk"
          value={level}
          onChange={event => {
            setLevel(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All Risk Levels</option>
          <option value="low">Low Risk</option>
          <option value="medium">Medium Risk</option>
          <option value="high">High Risk</option>
          <option value="critical">Critical Risk</option>
          <option value="unassessed">Unassessed</option>
        </select>

        <small>{pagination.total ?? 0} orders</small>

      </div>

      {error && !selected && (
        <p role="alert" className="ebd-fr-error">
          {error}
        </p>
      )}

      {loading && <p>Loading fraud history...</p>}

      <div className="ebd-fr-list">

        {orders.map(order => {

          const fraud = order.fraud || {};

          const risk = fraud.version
            ? fraud.level
            : "unassessed";

          return (

            <article
              className="ebd-fr-order"
              key={order._id}
            >

              <div>
                <strong>{order.orderNumber}</strong>
                <span>{order.customer?.name}</span>
                <small>{order.customer?.phone}</small>
              </div>

              <div>
                <small>Order Total</small>
                <strong>{money(order.total)}</strong>
                <small>{order.orderStatus}</small>
              </div>

              <div>
                <span className={
                  `ebd-fr-risk ebd-fr-${risk}`
                }>
                  {risk}
                </span>
                <strong>
                  {fraud.version
                    ? `${fraud.score}/100`
                    : "Not assessed"}
                </strong>
                <small>
                  {fraud.reviewStatus || "—"}
                </small>
              </div>

              <button
                onClick={() => {
                  setSelected(order);
                  setNote("");
                  setError("");
                }}
              >
                Review Details
              </button>

            </article>

          );

        })}

        {!loading && !orders.length && (
          <p>No matching orders found.</p>
        )}

      </div>

      <div className="ebd-fr-pagination">

        <button
          aria-label="Previous page"
          disabled={page <= 1 || loading}
          onClick={() => setPage(p => p - 1)}
        >
          <ChevronLeft size={18}/>
        </button>

        <span>
          Page {page} of {pagination.totalPages || 1}
        </span>

        <button
          aria-label="Next page"
          disabled={
            loading ||
            page >= (pagination.totalPages || 1)
          }
          onClick={() => setPage(p => p + 1)}
        >
          <ChevronRight size={18}/>
        </button>

      </div>

      {selected && (

        <div className="ebd-fr-overlay">

          <section
            className="ebd-fr-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Fraud review details"
          >

            <header className="ebd-fr-header">
              <h3>
                <ShieldAlert size={22}/>
                Fraud Review
              </h3>
              <button
                disabled={saving}
                onClick={() => {
                  setSelected(null);
                  setError("");
                }}
              >
                Close
              </button>
            </header>

            <p><b>{selected.orderNumber}</b></p>

            <p>
              {selected.customer?.name}
              {" — "}
              {selected.customer?.phone}
            </p>

            <h2>
              {selected.fraud?.version
                ? `${selected.fraud.score}/100`
                : "Unassessed"}
            </h2>

            <p>
              Review status:{" "}
              <b>
                {selected.fraud?.reviewStatus || "—"}
              </b>
            </p>

            <div className="ebd-fr-stats">

              {[
                ["Previous Orders", "totalOrders"],
                ["Delivered", "deliveredOrders"],
                ["Cancelled / Returned", "failedOrders"],
                ["Recent Orders", "recentOrders"]
              ].map(([label, key]) => (

                <div className="ebd-fr-stat" key={key}>
                  <small>{label}</small>
                  <strong>
                    {selected.fraud?.history?.[key] ?? "—"}
                  </strong>
                </div>

              ))}

            </div>

            <h3>Risk Indicators</h3>

            {(selected.fraud?.reasons || [])
              .map(reason => (

                <div
                  key={reason.code}
                  className="ebd-fr-reason"
                >
                  <span>{reason.description}</span>
                  <strong>
                    {reason.points > 0 ? "+" : ""}
                    {reason.points}
                  </strong>
                </div>

              ))}

            {!selected.fraud?.reasons?.length && (
              <p>No recorded risk indicators.</p>
            )}

            <p className="ebd-fr-help">
              Risk indicators are not proof of fraud.
              Verify the customer before making a decision.
            </p>

            {selected.fraud?.reviewNote && (
              <p>
                Previous note: {selected.fraud.reviewNote}
              </p>
            )}

            {selected.fraud?.reviewStatus === "pending" && (
              <>
                <label htmlFor="fraud-review-note">
                  Verification Note
                </label>

                <textarea
                  id="fraud-review-note"
                  value={note}
                  maxLength={500}
                  onChange={e => setNote(e.target.value)}
                  placeholder="Record customer verification details"
                />

                <div className="ebd-fr-actions">

                  <button
                    disabled={saving || note.trim().length < 3}
                    className="ebd-fr-approve"
                    onClick={() => review("approved")}
                  >
                    Approve Review
                  </button>

                  <button
                    disabled={saving || note.trim().length < 3}
                    className="ebd-fr-reject"
                    onClick={() => review("rejected")}
                  >
                    Reject Review
                  </button>

                </div>
              </>
            )}

            {selected.fraud?.reviewStatus === "rejected" && (
              <p className="ebd-fr-error">
                Review rejected. Cancel this order from
                Orders to restore reserved stock.
              </p>
            )}

            {error && (
              <p role="alert" className="ebd-fr-error">
                {error}
              </p>
            )}

          </section>

        </div>

      )}

    </section>

  );

}
