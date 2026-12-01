import { useState } from "react";
import { productApi } from "./productApi";
import "./inventoryReconciliation.css";

export default function InventoryReconciliation({
  token,
  onResolved
}) {
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState([]);
  const [values, setValues] = useState({});
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(nextPage = 1) {
    setLoading(true);
    setError("");

    try {
      const response = await productApi.listReconciliation(
        token,
        nextPage
      );

      setRecords(response.data || []);
      setPage(response.pagination?.page || 1);
      setTotalPages(response.pagination?.totalPages || 0);
      setTotal(response.pagination?.total || 0);
      setValues({});
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function change(recordId, size, value) {
    setValues(previous => ({
      ...previous,
      [recordId]: {
        ...previous[recordId],
        [size]: value
      }
    }));
  }

  function getAllocations(record) {
    const product = record.product;

    if (!product) return [];

    if (!product.hasSizeVariants) {
      return [{
        size: "",
        quantity: record.quantity
      }];
    }

    return (product.sizeVariants || []).map(variant => ({
      size: variant.size,
      quantity: Number(
        values[record._id]?.[variant.size] || 0
      )
    }));
  }

  function isValid(record, allocations) {
    return Boolean(record.product) &&
      allocations.length > 0 &&
      allocations.every(item =>
        Number.isSafeInteger(item.quantity) &&
        item.quantity >= 0
      ) &&
      allocations.reduce(
        (sum, item) => sum + item.quantity,
        0
      ) === record.quantity;
  }

  async function resolve(record) {
    const allocations = getAllocations(record);

    if (!isValid(record, allocations)) {
      setError("Allocate the complete pending quantity.");
      return;
    }

    if (!window.confirm(
      `Restore ${record.quantity} units to ${record.product.name}?`
    )) return;

    setSaving(record._id);
    setError("");
    setNotice("");

    try {
      await productApi.resolveReconciliation(
        token,
        record._id,
        {
          version: record.product.__v,
          allocations: allocations.filter(
            item => item.quantity > 0
          )
        }
      );

      setNotice("Stock allocated successfully.");

      await load(1);
      await onResolved?.();

    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="ebd-ir">
      <div className="ebd-ir-heading">
        <div>
          <h3>Stock Reconciliation</h3>
          <p>Allocate stock returned from historical orders.</p>
        </div>

        <button
          type="button"
          disabled={loading || Boolean(saving)}
          onClick={() => {
            setOpen(!open);
            if (!open) load(1);
          }}
        >
          {open ? "Close" : "Manage Returned Stock"}
        </button>
      </div>

      {open && (
        <div className="ebd-ir-content">

          <div className="ebd-ir-toolbar">
            <strong>{total} pending records</strong>

            <button
              type="button"
              disabled={loading || Boolean(saving)}
              onClick={() => load(page)}
            >
              Refresh
            </button>
          </div>

          {error && (
            <p className="pm-error" role="alert">{error}</p>
          )}

          {notice && (
            <p className="pm-success" role="status">{notice}</p>
          )}

          {loading && <p>Loading returned stock...</p>}

          {!loading && !error && records.length === 0 && (
            <p>No pending stock reconciliation records.</p>
          )}

          {!loading && records.map(record => {
            const product = record.product;
            const allocations = getAllocations(record);

            const allocated = allocations.reduce(
              (sum, item) => sum + item.quantity,
              0
            );

            const valid = isValid(record, allocations);

            return (
              <article
                className="ebd-ir-record"
                key={record._id}
              >
                <h4>{product?.name || record.sku}</h4>

                <div className="ebd-ir-meta">
                  <span>SKU: {record.sku}</span>

                  <span>
                    Order: {record.order?.orderNumber || "Unavailable"}
                  </span>

                  <span>
                    Original size: {record.originalSize || "Regular"}
                  </span>

                  <span>
                    Reason: {record.reason.replaceAll("_", " ")}
                  </span>

                  <strong>
                    Pending stock: {record.quantity} pcs
                  </strong>
                </div>

                {!product && (
                  <p className="pm-error">
                    Product unavailable. Allocation disabled.
                  </p>
                )}

                {product?.hasSizeVariants && (
                  <div className="ebd-ir-sizes">
                    {product.sizeVariants.map(variant => (
                      <label key={variant.size}>
                        <span>
                          Size {variant.size}
                          <small>
                            Current: {variant.stock}
                          </small>
                        </span>

                        <input
                          type="number"
                          min="0"
                          max={record.quantity}
                          step="1"
                          disabled={Boolean(saving)}
                          value={
                            values[record._id]?.[variant.size] ?? ""
                          }
                          placeholder="0"
                          onChange={event => change(
                            record._id,
                            variant.size,
                            event.target.value
                          )}
                        />
                      </label>
                    ))}
                  </div>
                )}

                {product && !product.hasSizeVariants && (
                  <p>
                    Restore {record.quantity} units to regular stock.
                  </p>
                )}

                <div className="ebd-ir-footer">
                  <strong>
                    Allocated: {allocated} / {record.quantity}
                  </strong>

                  <button
                    type="button"
                    className="ebd-ir-confirm"
                    disabled={
                      !valid ||
                      loading ||
                      Boolean(saving)
                    }
                    onClick={() => resolve(record)}
                  >
                    {saving === record._id
                      ? "Saving..."
                      : "Confirm Stock Allocation"}
                  </button>
                </div>
              </article>
            );
          })}

          {totalPages > 1 && (
            <div className="ebd-ir-toolbar">
              <button
                type="button"
                disabled={page <= 1 || loading || Boolean(saving)}
                onClick={() => load(page - 1)}
              >
                Previous
              </button>

              <span>Page {page} of {totalPages}</span>

              <button
                type="button"
                disabled={
                  page >= totalPages ||
                  loading ||
                  Boolean(saving)
                }
                onClick={() => load(page + 1)}
              >
                Next
              </button>
            </div>
          )}

        </div>
      )}
    </section>
  );
}
