import { useEffect, useState } from "react";
import {
  ShieldOff,
  ShieldCheck,
  ChevronDown
} from "lucide-react";

import "./blacklistManager.css";

const API = import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api";

async function request(token, path = "", options = {}) {

  const response = await fetch(
    `${API}/admin/orders/fraud/blacklist${path}`,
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
      result.message || "Blacklist request failed"
    );
  }

  return result;

}

export default function BlacklistManager({ token }) {

  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {

    if (!open) return;

    let active = true;

    const controller = new AbortController();

    setLoading(true);
    setError("");

    request(token, `?page=${page}`, {
      signal: controller.signal
    })
      .then(result => {

        if (!active) return;

        setRecords(result.data || []);
        setPagination(result.pagination || {});

      })
      .catch(err => {

        if (!active) return;

        setRecords([]);
        setError(err.message);

      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };

  }, [token, open, page, refresh]);

  async function block(event) {

    event.preventDefault();

    if (saving) return;

    if (!window.confirm(
      "Block this verified customer phone number?"
    )) return;

    setSaving(true);
    setMessage("");
    setError("");

    try {

      await request(token, "", {
        method: "POST",
        body: JSON.stringify({
          phone: phone.trim(),
          reason: reason.trim()
        })
      });

      setMessage("Customer phone successfully blocked.");
      setPhone("");
      setReason("");
      setPage(1);
      setRefresh(v => v + 1);

    } catch (err) {

      setError(err.message);

    } finally {

      setSaving(false);

    }

  }

  async function unblock(number) {

    if (saving) return;

    const note = window.prompt(
      "Enter the reason for unblocking this customer:"
    );

    if (note === null) return;

    if (note.trim().length < 5) {
      setError("Please enter a valid unblock reason.");
      return;
    }

    setSaving(true);
    setMessage("");
    setError("");

    try {

      await request(
        token,
        `/${encodeURIComponent(number)}/unblock`,
        {
          method: "PATCH",
          body: JSON.stringify({
            reason: note.trim()
          })
        }
      );

      setMessage("Customer successfully unblocked.");
      setPage(1);
      setRefresh(v => v + 1);

    } catch (err) {

      setError(err.message);

    } finally {

      setSaving(false);

    }

  }

  return (

    <section className="ebd-blacklist">

      <button
        type="button"
        className="ebd-bl-toggle"
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >

        <ShieldOff size={21}/>

        <strong>Customer Blacklist</strong>

        <ChevronDown size={18}/>

      </button>

      {open && (

        <div className="ebd-bl-content">

          <p>
            Block only verified abusive customers.
            A high fraud score alone is not proof of fraud.
          </p>

          <form
            className="ebd-bl-form"
            onSubmit={block}
          >

            <label>
              Customer Phone Number

              <input
                type="tel"
                value={phone}
                required
                maxLength={14}
                placeholder="01XXXXXXXXX"
                onChange={e => setPhone(e.target.value)}
              />
            </label>

            <label>
              Reason for Blocking

              <textarea
                value={reason}
                required
                minLength={5}
                maxLength={500}
                placeholder="Record the verified reason"
                onChange={e => setReason(e.target.value)}
              />
            </label>

            <button
              type="submit"
              className="ebd-bl-block"
              disabled={saving || loading}
            >
              <ShieldOff size={16}/>
              Block Customer
            </button>

          </form>

          {error && (
            <p role="alert" className="ebd-bl-error">
              {error}
            </p>
          )}

          {message && (
            <p role="status" className="ebd-bl-success">
              {message}
            </p>
          )}

          <h3>
            Blocked Customers ({pagination.total ?? 0})
          </h3>

          {loading && <p>Loading blacklist...</p>}

          {records.map(record => (

            <article
              key={record._id}
              className="ebd-bl-record"
            >

              <div>

                <strong>{record.phone}</strong>
                <p>{record.reason}</p>

                <small>
                  Blocked: {
                    new Date(record.blockedAt)
                      .toLocaleDateString("en-BD")
                  }
                </small>

              </div>

              <button
                type="button"
                disabled={saving || loading}
                onClick={() => unblock(record.phone)}
              >
                <ShieldCheck size={16}/>
                Unblock
              </button>

            </article>

          ))}

          {!loading && !records.length && !error && (
            <p>No blocked customers.</p>
          )}

          <div className="ebd-bl-pages">

            <button
              disabled={page <= 1 || loading}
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

      )}

    </section>

  );

}
